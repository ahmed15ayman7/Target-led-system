-- ----------------------------------------------------------------- packaging cost
-- The price list has to show the two halves of the packaging cost separately: the box
-- that goes on every piece, and the carton divided over the pieces inside it. Both
-- already exist on the packaging item each product is linked to (products.box_id,
-- products.carton_id), so nothing new is stored here. What changes is honesty: when a
-- product has no box or no carton, or the linked item has no price, the cost and the
-- profit come back NULL instead of a number that quietly assumes free packaging.
-- the old view's columns are renamed below, and replace cannot rename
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
)
select product_id,
       piece_price                                                as pack_cost_piece,
       carton_price                                               as pack_cost_carton,
       case when piece_price is not null and carton_price is not null
            then piece_price + carton_price / per_carton end       as pack_cost,
       case when piece_price is not null and carton_price is not null
            then factory_price + piece_price + carton_price / per_carton end as unit_cost,
       (piece_price is not null and carton_price is not null)      as cost_known,
       wholesale_price,
       case when piece_price is not null and carton_price is not null and wholesale_price > 0
            then round((wholesale_price - (factory_price + piece_price + carton_price / per_carton))
                       / wholesale_price * 100, 2) end            as profit_pct
  from parts;

-- The two numbers are edited from the price list, but they belong to the packaging item,
-- so every product that uses the same box or carton moves with them. Office only.
create or replace function public.set_packaging_price(p jsonb) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id    text := nullif(p->>'packaging_id', '');
  v_price numeric := (p->>'price')::numeric;
begin
  if app_role() not in ('owner','accountant') then
    raise exception 'مش مسموح لك تعدّل سعر التغليف';
  end if;
  if v_id is null or v_price is null then
    raise exception 'packaging_id and price are required';
  end if;
  if v_price < 0 then
    raise exception 'سعر التغليف مش ممكن يكون بالسالب';
  end if;
  update public.packaging set price = v_price where id = v_id;
  if not found then
    raise exception 'التغليف مش موجود';
  end if;
end;
$$;

grant execute on function public.set_packaging_price(jsonb) to authenticated;
