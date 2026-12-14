-- 0022_invoice_paid_per_invoice.sql
-- The per-invoice "rest" used to come from a FIFO split of every payment the
-- customer ever made, so the oldest invoice looked settled and the whole
-- remainder landed on the newest one. A payment now settles the invoice it is
-- linked to; only payments with no invoice (and a credit opening balance) are
-- spread over the oldest open invoices first.
create or replace function public.open_invoices(p_party uuid)
returns table(invoice_id uuid, no text, date date, due date, total numeric, rest numeric)
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  unalloc numeric;
  op      numeric;
  r       record;
  paid_linked numeric;
  rest_v  numeric;
  cover   numeric;
begin
  select coalesce(sum(pm.amount), 0) into unalloc
    from payments pm where pm.party_id = p_party and pm.invoice_id is null;

  select opening_balance into op from parties where id = p_party;
  if op < 0 then unalloc := unalloc + (-op); op := 0; end if;
  unalloc := unalloc - least(unalloc, op);

  for r in
    select i.id, i.no, i.date, i.pay_type, i.due_date, t.total, pt.credit_days
      from invoices i
      join v_invoice_totals t on t.invoice_id = i.id
      join parties pt on pt.id = i.party_id
     where i.party_id = p_party and i.type = 'sale' and i.status <> 'cancelled'
     order by i.date, i.created_at
  loop
    select coalesce(sum(pm.amount), 0) into paid_linked
      from payments pm where pm.invoice_id = r.id;

    rest_v := round(r.total - paid_linked, 2);
    if rest_v > 0.009 then
      cover := least(unalloc, rest_v);
      unalloc := unalloc - cover;
      rest_v := round(rest_v - cover, 2);
    end if;

    if rest_v > 0.009 then
      invoice_id := r.id;
      no := r.no;
      date := r.date;
      total := r.total;
      rest := rest_v;
      due := coalesce(r.due_date, case when r.pay_type = 'credit' then r.date + r.credit_days else r.date end);
      return next;
    end if;
  end loop;
end $function$;
