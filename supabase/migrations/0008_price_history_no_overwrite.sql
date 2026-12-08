-- Every price change is its own row.
--
-- 0007 made (product_id, effective_from) unique so a list could be loaded twice
-- without duplicating rows, but that meant a same-day correction overwrote the
-- earlier value and its history was lost. The owner's rule is that history is
-- never lost, so the unique constraint goes and every call inserts a new row.
-- The current price is still the newest effective_from (then the newest created_at).

alter table public.product_prices
  drop constraint if exists product_prices_product_id_effective_from_key;

create or replace view public.v_product_price_current as
select distinct on (product_id)
       product_id, price, confirmed, effective_from, source
from public.product_prices
order by product_id, effective_from desc, created_at desc;

create or replace function public.set_product_price(p jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_product text := p->>'product_id';
  v_price numeric := (p->>'price')::numeric;
  v_confirmed boolean := coalesce((p->>'confirmed')::boolean, false);
  v_from date := coalesce((p->>'effective_from')::date, current_date);
  v_id uuid;
begin
  if v_product is null or v_price is null then
    raise exception 'product_id and price are required';
  end if;

  insert into public.product_prices (product_id, price, confirmed, effective_from, source)
  values (v_product, v_price, v_confirmed, v_from, p->>'source')
  returning id into v_id;

  -- Keep the cache in step only when this row is the newest for the product.
  update public.products
     set wholesale_price = v_price,
         wholesale_price_confirmed = v_confirmed
   where id = v_product
     and not exists (
       select 1 from public.v_product_price_current c
        where c.product_id = v_product and c.effective_from > v_from
     );

  return v_id;
end;
$$;

grant execute on function public.set_product_price(jsonb) to authenticated;
