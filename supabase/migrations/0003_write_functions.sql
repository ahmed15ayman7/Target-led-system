-- 0003_write_functions.sql
-- Transactional writes. Anything that must land as one unit (an invoice with
-- its lines and its collection, a transfer with its lines, a van day close,
-- a quote) goes through one of these functions, so the transaction lives in
-- the database next to the RLS policies. Functions are SECURITY INVOKER: they
-- run with the caller's role and every statement inside still passes RLS.
--
-- Rules implemented here: docs/02-business-rules.md §5 (invoices, numbering,
-- status), §6 (cash/credit), §9 (transfers, day close), §13 (quotes).

-- ---------------------------------------------------------------- sales
-- p = {id?, no?, party_id, date?, van_id?, pay_type, due_date?, discount?,
--      driver?, note?, order_id?, paid?, method?, lines:[{product_id, name,
--      cartons, qty, price, total}]}
create or replace function public.save_sale_invoice(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id      uuid := nullif(p->>'id', '')::uuid;
  v_no      text := nullif(p->>'no', '');
  v_party   uuid := nullif(p->>'party_id', '')::uuid;
  v_date    date := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_van     uuid := nullif(p->>'van_id', '')::uuid;
  v_pay     pay_type := coalesce(nullif(p->>'pay_type', '')::pay_type, 'cash');
  v_due     date := nullif(p->>'due_date', '')::date;
  v_disc    numeric := coalesce(nullif(p->>'discount', '')::numeric, 0);
  v_driver  text := nullif(p->>'driver', '');
  v_note    text := nullif(p->>'note', '');
  v_order   text := nullif(p->>'order_id', '');
  v_paid    numeric := coalesce(nullif(p->>'paid', '')::numeric, 0);
  v_method  text := coalesce(nullif(p->>'method', ''), 'كاش');
  v_credit  boolean;
  v_days    int;
  v_line    jsonb;
  v_qty     numeric;
  v_tries   int := 0;
begin
  if v_party is null then raise exception 'اختار العميل الأول'; end if;
  select credit_allowed, coalesce(nullif(credit_days, 0), 15) into v_credit, v_days
    from parties where id = v_party and type = 'customer';
  if not found then raise exception 'العميل مش موجود'; end if;
  if v_pay = 'credit' and not v_credit then
    raise exception 'العميل مش مسموح له بالآجل';
  end if;
  if v_pay = 'credit' and v_due is null then v_due := v_date + v_days; end if;
  if v_pay = 'cash' then v_due := null; end if;
  if v_van is not null and v_driver is null then
    select driver_name into v_driver from vans where id = v_van;
  end if;

  if v_id is null then
    loop
      v_tries := v_tries + 1;
      begin
        v_no := coalesce(v_no, next_doc_no('S'));
        insert into invoices (type, no, date, party_id, van_id, pay_type, due_date, discount,
                              status, driver, note, order_id)
        values ('sale', v_no, v_date, v_party, v_van, v_pay, v_due, v_disc,
                'new', v_driver, v_note, v_order)
        returning id into v_id;
        exit;
      exception when unique_violation then
        v_no := null;
        if v_tries >= 5 then raise; end if;
      end;
    end loop;
  else
    update invoices set no = coalesce(v_no, no), date = v_date, party_id = v_party, van_id = v_van,
           pay_type = v_pay, due_date = v_due, discount = v_disc, driver = v_driver, note = v_note,
           order_id = coalesce(v_order, order_id)
     where id = v_id and type = 'sale';
    if not found then raise exception 'الفاتورة مش موجودة أو مش مسموح تعدّلها'; end if;
    delete from invoice_lines where invoice_id = v_id;
    -- Rewriting a collection needs the delete right on payments; drivers keep
    -- the collection exactly as it was recorded and only office roles change it.
    if app_role() in ('owner', 'accountant') then
      delete from payments where invoice_id = v_id;
    else
      v_paid := null;
    end if;
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    v_qty := coalesce(nullif(v_line->>'qty', '')::numeric, 0);
    continue when v_qty <= 0;
    insert into invoice_lines (invoice_id, product_id, packaging_id, name, cartons, qty, price, total)
    values (
      v_id,
      nullif(v_line->>'product_id', ''),
      nullif(v_line->>'packaging_id', ''),
      coalesce(nullif(v_line->>'name', ''), '—'),
      coalesce(nullif(v_line->>'cartons', '')::numeric, 0),
      v_qty,
      coalesce(nullif(v_line->>'price', '')::numeric, 0),
      coalesce(nullif(v_line->>'total', '')::numeric,
               v_qty * coalesce(nullif(v_line->>'price', '')::numeric, 0))
    );
  end loop;

  if v_paid is not null and v_paid > 0 then
    insert into payments (party_id, date, amount, method, van_id, invoice_id, note)
    values (v_party, v_date, v_paid, v_method, v_van, v_id, 'مدفوع على الفاتورة');
  end if;

  if v_order is not null then
    update store_orders set status = 'converted', invoice_id = v_id
     where id = v_order and status <> 'cancelled';
  end if;

  return v_id;
end $$;

-- ------------------------------------------------- factory / packaging buys
-- p = {id?, no?, type:'factory'|'pack', party_id, date?, van_id?, note?,
--      lines:[{product_id|packaging_id, name, cartons, qty, price, total}]}
create or replace function public.save_purchase_invoice(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id    uuid := nullif(p->>'id', '')::uuid;
  v_type  invoice_type := (p->>'type')::invoice_type;
  v_no    text := nullif(p->>'no', '');
  v_party uuid := nullif(p->>'party_id', '')::uuid;
  v_date  date := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_van   uuid := nullif(p->>'van_id', '')::uuid;
  v_note  text := nullif(p->>'note', '');
  v_line  jsonb;
  v_qty   numeric;
  v_tries int := 0;
begin
  if v_type not in ('factory', 'pack') then raise exception 'نوع الفاتورة غلط'; end if;
  if v_party is null then raise exception 'اختار المورد'; end if;

  if v_id is null then
    loop
      v_tries := v_tries + 1;
      begin
        v_no := coalesce(v_no, next_doc_no(case v_type when 'factory' then 'F' else 'K' end));
        insert into invoices (type, no, date, party_id, van_id, pay_type, status, note)
        values (v_type, v_no, v_date, v_party, v_van, 'cash', 'delivered', v_note)
        returning id into v_id;
        exit;
      exception when unique_violation then
        v_no := null;
        if v_tries >= 5 then raise; end if;
      end;
    end loop;
  else
    update invoices set no = coalesce(v_no, no), date = v_date, party_id = v_party,
           van_id = v_van, note = v_note
     where id = v_id and type = v_type;
    if not found then raise exception 'الفاتورة مش موجودة'; end if;
    delete from invoice_lines where invoice_id = v_id;
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    v_qty := coalesce(nullif(v_line->>'qty', '')::numeric, 0);
    continue when v_qty <= 0;
    insert into invoice_lines (invoice_id, product_id, packaging_id, name, cartons, qty, price, total)
    values (
      v_id,
      nullif(v_line->>'product_id', ''),
      nullif(v_line->>'packaging_id', ''),
      coalesce(nullif(v_line->>'name', ''), '—'),
      coalesce(nullif(v_line->>'cartons', '')::numeric, 0),
      v_qty,
      coalesce(nullif(v_line->>'price', '')::numeric, 0),
      coalesce(nullif(v_line->>'total', '')::numeric,
               v_qty * coalesce(nullif(v_line->>'price', '')::numeric, 0))
    );
  end loop;

  return v_id;
end $$;

-- ------------------------------------------------------- load / return
-- p = {date?, from_van_id?, to_van_id?, note?, lines:[{product_id, name, cartons, qty}]}
create or replace function public.save_transfer(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id   uuid;
  v_line jsonb;
  v_qty  numeric;
begin
  insert into transfers (date, from_van_id, to_van_id, note)
  values (coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date),
          nullif(p->>'from_van_id', '')::uuid, nullif(p->>'to_van_id', '')::uuid, nullif(p->>'note', ''))
  returning id into v_id;
  for v_line in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    v_qty := coalesce(nullif(v_line->>'qty', '')::numeric, 0);
    continue when v_qty <= 0;
    insert into transfer_lines (transfer_id, product_id, name, cartons, qty)
    values (v_id, v_line->>'product_id', coalesce(nullif(v_line->>'name', ''), '—'),
            coalesce(nullif(v_line->>'cartons', '')::numeric, 0), v_qty);
  end loop;
  return v_id;
end $$;

-- ------------------------------------------------------------ day close
-- p = {van_id, date, driver_name?, odo_start?, odo_end?, cash_handed?, note?}
create or replace function public.save_van_day(p jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into van_days (van_id, date, driver_name, odo_start, odo_end, cash_handed, note)
  values ((p->>'van_id')::uuid,
          coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date),
          nullif(p->>'driver_name', ''),
          nullif(p->>'odo_start', '')::numeric,
          nullif(p->>'odo_end', '')::numeric,
          nullif(p->>'cash_handed', '')::numeric,
          nullif(p->>'note', ''))
  on conflict (van_id, date) do update
    set driver_name = excluded.driver_name, odo_start = excluded.odo_start,
        odo_end = excluded.odo_end, cash_handed = excluded.cash_handed,
        note = excluded.note, updated_by = auth.uid(), updated_at = now();
end $$;

-- ---------------------------------------------------------------- quotes
-- p = {no?, date, valid_days?, party_id?, customer{}, lines[], with_qty?,
--      discount?, note?, total?}
create or replace function public.save_quote(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id    uuid := nullif(p->>'id', '')::uuid;
  v_no    text := nullif(p->>'no', '');
  v_tries int := 0;
begin
  if v_id is null then
    loop
      v_tries := v_tries + 1;
      begin
        v_no := coalesce(v_no, next_doc_no('Q'));
        insert into quotes (no, date, valid_days, party_id, customer, lines, with_qty, discount, note, total)
        values (v_no,
                coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date),
                coalesce(nullif(p->>'valid_days', '')::int, 15),
                nullif(p->>'party_id', '')::uuid,
                coalesce(p->'customer', '{}'::jsonb),
                coalesce(p->'lines', '[]'::jsonb),
                coalesce((p->>'with_qty')::boolean, false),
                coalesce(nullif(p->>'discount', '')::numeric, 0),
                nullif(p->>'note', ''),
                coalesce(nullif(p->>'total', '')::numeric, 0))
        returning id into v_id;
        exit;
      exception when unique_violation then
        v_no := null;
        if v_tries >= 5 then raise; end if;
      end;
    end loop;
  end if;
  return v_id;
end $$;

grant execute on function public.save_sale_invoice(jsonb)     to authenticated;
grant execute on function public.save_purchase_invoice(jsonb) to authenticated;
grant execute on function public.save_transfer(jsonb)         to authenticated;
grant execute on function public.save_van_day(jsonb)          to authenticated;
grant execute on function public.save_quote(jsonb)            to authenticated;
