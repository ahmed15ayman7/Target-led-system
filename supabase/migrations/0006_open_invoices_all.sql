-- 0006_open_invoices_all.sql
-- The FIFO in open_invoices(party) is per customer. The credit screen and the
-- home page need the same numbers for every customer at once, so this exposes
-- it as a set. Still derived: nothing is stored.

create or replace function public.open_invoices_all()
returns table (party_id uuid, invoice_id uuid, no text, date date, due date, total numeric, rest numeric)
language sql stable security invoker set search_path = public as $$
  select p.id, o.invoice_id, o.no, o.date, o.due, o.total, o.rest
    from public.parties p
    cross join lateral public.open_invoices(p.id) o
   where p.type = 'customer'
$$;

grant execute on function public.open_invoices_all() to authenticated;
