-- ------------------------------------------------------------------ profit on cost
-- His price list shows the profit per piece in pounds and as a percentage of COST, not
-- of the selling price: 5.74 over 13.76 reads 42%, which is markup. The old figure was
-- margin on the selling price (11% on the same row), so this is a different number on
-- purpose, not a correction of the old one.
drop view if exists public.v_product_cost;
create view public.v_product_cost with (security_invoker = true) as
with parts as (
  select p.id            as product_id,
         p.per_carton,
         p.factory_price,
         p.wholesale_price,
         nullif(b.price, 0) as piece_price,
         nullif(c.price, 0) as carton_price
    from public.products p
    left join public.packaging b on b.id = p.box_id
    left join public.packaging c on c.id = p.carton_id
), costed as (
  select product_id, per_carton, factory_price, wholesale_price, piece_price, carton_price,
         case when piece_price is not null and carton_price is not null
              then piece_price + carton_price / per_carton end        as pack_cost,
         case when piece_price is not null and carton_price is not null
              then factory_price + piece_price + carton_price / per_carton end as unit_cost,
         (piece_price is not null and carton_price is not null)        as cost_known
    from parts
)
select product_id,
       piece_price                                    as pack_cost_piece,
       carton_price                                   as pack_cost_carton,
       pack_cost,
       unit_cost,
       cost_known,
       wholesale_price,
       case when cost_known then round(wholesale_price - unit_cost, 2) end          as profit_piece,
       case when cost_known and unit_cost > 0
            then round((wholesale_price - unit_cost) / unit_cost * 100) end         as profit_pct,
       case when per_carton > 0 then round(wholesale_price * per_carton, 2) end     as carton_price
  from costed;

-- The factory price is one of the two numbers he types on the price list now, so it
-- needs a write path that is not a wholesale price change. Office only.
create or replace function public.set_factory_price(p jsonb) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id    text := nullif(p->>'product_id', '');
  v_price numeric := (p->>'price')::numeric;
begin
  if app_role() not in ('owner','accountant') then
    raise exception 'مش مسموح لك تعدّل سعر المصنع';
  end if;
  if v_id is null or v_price is null then
    raise exception 'product_id and price are required';
  end if;
  if v_price < 0 then
    raise exception 'سعر المصنع مش ممكن يكون بالسالب';
  end if;
  update public.products set factory_price = v_price where id = v_id;
  if not found then
    raise exception 'الصنف مش موجود';
  end if;
end;
$$;

grant execute on function public.set_factory_price(jsonb) to authenticated;
