-- Prices and received quantities are data, not code.
--
-- The prototype's wholesale prices are temporary and a real list is coming, and
-- the first factory invoice (F-0001) was booked without confirmed received
-- quantities. Both arrive later as plain data updates. Nothing here changes a
-- single business rule; it only gives the two facts somewhere to live with their
-- history intact.
--
-- products.wholesale_price stays as the current-value cache so every existing
-- view, RPC and screen keeps working. The price of record is the newest row in
-- product_prices, and set_product_price keeps the cache in step.

create table if not exists public.product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  price numeric(12, 2) not null check (price >= 0),
  -- false = temporary / not agreed by the owner yet. Never presented as agreed.
  confirmed boolean not null default false,
  effective_from date not null default current_date,
  source text,
  created_at timestamptz not null default now(),
  unique (product_id, effective_from)
);

comment on table public.product_prices is
  'Wholesale price history. The newest effective_from row per product is the price of record; products.wholesale_price is a cache kept in step by set_product_price().';

alter table public.product_prices enable row level security;

drop policy if exists price_read on public.product_prices;
create policy price_read on public.product_prices
  for select using (app_role() in ('owner', 'accountant', 'warehouse'));

drop policy if exists price_write on public.product_prices;
create policy price_write on public.product_prices
  for all using (app_role() in ('owner', 'accountant'))
  with check (app_role() in ('owner', 'accountant'));

grant select on public.product_prices to authenticated;

-- The prototype prices are seeded as temporary rows in supabase/seed.sql, after
-- the products exist (migrations run before the seed).

create or replace view public.v_product_price_current as
select distinct on (product_id)
       product_id, price, confirmed, effective_from, source
from public.product_prices
order by product_id, effective_from desc, created_at desc;

grant select on public.v_product_price_current to authenticated;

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
  on conflict (product_id, effective_from) do update
    set price = excluded.price,
        confirmed = excluded.confirmed,
        source = excluded.source,
        created_at = now()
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

-- Load a whole list in one call: [{"product_id": "...", "price": 123.5,
-- "confirmed": false, "effective_from": "2026-12-09", "source": "..."}, ...]
create or replace function public.load_price_list(p jsonb)
returns int
language plpgsql
security invoker
as $$
declare
  item jsonb;
  n int := 0;
begin
  for item in select * from jsonb_array_elements(p)
  loop
    perform public.set_product_price(item);
    n := n + 1;
  end loop;
  return n;
end;
$$;

grant execute on function public.load_price_list(jsonb) to authenticated;

-- Received quantities for an invoice whose goods were not fully received
-- (F-0001). Pass the lines you actually received:
--   {"invoice_id": "...", "lines": [{"line_id": "...", "received_qty": 40}, ...]}
-- The invoice starts counting towards stock only when every line has a
-- received_qty and receive_invoice_lines() flips received_confirmed.
create or replace function public.receive_invoice_lines(p jsonb)
returns boolean
language plpgsql
security invoker
as $$
declare
  v_invoice uuid := (p->>'invoice_id')::uuid;
  line jsonb;
  v_missing int;
begin
  for line in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb))
  loop
    update public.invoice_lines
       set received_qty = (line->>'received_qty')::numeric
     where id = (line->>'line_id')::uuid
       and invoice_id = v_invoice;
  end loop;

  select count(*) into v_missing
    from public.invoice_lines
   where invoice_id = v_invoice and received_qty is null;

  if v_missing = 0 then
    update public.invoices set received_confirmed = true where id = v_invoice;
    return true;
  end if;

  update public.invoices set received_confirmed = false where id = v_invoice;
  return false;
end;
$$;

grant execute on function public.receive_invoice_lines(jsonb) to authenticated;
