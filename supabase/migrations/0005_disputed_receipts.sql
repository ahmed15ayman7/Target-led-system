-- 0005_disputed_receipts.sql
-- The owner says the first factory order (F-0001) is wrong: the full goods were
-- not received, and the real received quantities are still coming.
--
-- So the schema can hold a receipt separately from the invoice:
--   invoices.received_confirmed  false = the goods on this invoice are not yet
--                                accepted as received; nothing enters stock.
--   invoice_lines.received_qty   pieces actually received for that line. When it
--                                is filled in, it replaces qty as the stock move.
--
-- Loading the real received list is then a data update, not a migration:
--   update invoice_lines set received_qty = <pieces> where invoice_id = ... and product_id = ...;
--   update invoices set received_confirmed = true where id = ...;
--
-- Nothing else changes: the invoice still counts towards the supplier balance
-- (we owe what the factory invoiced) and the factory invoice still numbers and
-- prints exactly as before.

alter table public.invoices
  add column if not exists received_confirmed boolean not null default true;
alter table public.invoice_lines
  add column if not exists received_qty numeric(12,2) check (received_qty is null or received_qty >= 0);

comment on column public.invoices.received_confirmed is
  'false = goods not yet accepted as received; the invoice does not move stock';
comment on column public.invoice_lines.received_qty is
  'pieces actually received; when set it replaces qty in v_product_moves and v_packaging_stock';

-- ------------------------------------------------------------------ stock
-- Same view as 0001_init.sql, with two additions in the factory branch: only
-- confirmed receipts move stock, and the quantity is what was received.
create or replace view public.v_product_moves with (security_invoker = true) as
  select p.id as product_id, null::uuid as van_id, p.opening_qty as qty, null::date as date, 'opening'::text as source
    from public.products p where p.opening_qty <> 0
  union all
  select l.product_id, i.van_id, coalesce(l.received_qty, l.qty), i.date, 'factory'
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'factory' and i.status <> 'cancelled' and i.received_confirmed
     and l.product_id is not null
  union all
  select l.product_id, i.van_id, -l.qty, i.date, 'sale'
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'sale' and i.status <> 'cancelled'
  union all
  select tl.product_id, t.from_van_id, -tl.qty, t.date, 'transfer_out'
    from public.transfer_lines tl join public.transfers t on t.id = tl.transfer_id
  union all
  select tl.product_id, t.to_van_id, tl.qty, t.date, 'transfer_in'
    from public.transfer_lines tl join public.transfers t on t.id = tl.transfer_id
  union all
  select a.product_id, a.van_id, a.delta, a.date, 'adjustment'
    from public.adjustments a where a.kind = 'product';

-- Packaging behaves the same way: boxes and cartons are only consumed by goods
-- that were actually received.
create or replace view public.v_packaging_stock with (security_invoker = true) as
with moves as (
  select k.id as packaging_id, k.opening_qty as qty from public.packaging k
  union all
  select l.packaging_id, l.qty
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'pack' and i.status <> 'cancelled' and l.packaging_id is not null
  union all   -- one box per piece
  select p.box_id, -coalesce(l.received_qty, l.qty)
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
    join public.products p on p.id = l.product_id
   where i.type = 'factory' and i.status <> 'cancelled' and i.received_confirmed
     and p.box_id is not null
  union all   -- cartons as written, else ceil(qty / per_carton)
  select p.carton_id,
         -(case when l.cartons > 0 then l.cartons
                else ceil(coalesce(l.received_qty, l.qty) / p.per_carton) end)
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
    join public.products p on p.id = l.product_id
   where i.type = 'factory' and i.status <> 'cancelled' and i.received_confirmed
     and p.carton_id is not null
  union all
  select a.packaging_id, a.delta from public.adjustments a where a.kind = 'pack'
)
select packaging_id, sum(qty) as qty from moves group by packaging_id;

-- Prices typed in the prototype are not agreed prices yet. The flag is what the
-- UI reads to show "غير مؤكد" next to them, and it flips in one place when the
-- owner confirms.
alter table public.products
  add column if not exists wholesale_price_confirmed boolean not null default true;

comment on column public.products.wholesale_price_confirmed is
  'false = the wholesale price is still a proposal; the UI must not present it as agreed';
