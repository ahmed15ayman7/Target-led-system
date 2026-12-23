-- 0025_zero_price_guard.sql
-- A product added to the catalogue with no selling price yet (p24-p27 arrived from
-- the factory statement with a cost and no price) used to flow into a sale line at
-- 0 and save without a word: the editor only checked that a line had a quantity.
-- Now a sale line at zero price needs the caller to say so explicitly
-- (confirm_zero_price), so a free line is still possible but never accidental.
-- Nothing else in save_sale_invoice changes.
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
  v_zero    text;
  v_tries   int := 0;
begin
  -- a sale line at zero price is a free line. It is allowed, but never silently:
  -- the caller has to say confirm_zero_price = true. A product whose selling price
  -- has not been set yet (a new catalogue item at 0) therefore cannot slip into an
  -- invoice unnoticed, while a deliberate free line stays possible.
  if not coalesce((p->>'confirm_zero_price')::boolean, false) then
    select string_agg(coalesce(nullif(x->>'name', ''), x->>'product_id', '—'), '، ')
      into v_zero
      from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
     where coalesce(nullif(x->>'qty', '')::numeric, 0) > 0
       and coalesce(nullif(x->>'price', '')::numeric, 0) <= 0;
    if v_zero is not null then
      raise exception 'السطور دي بسعر صفر: %. لو البيع مجاني فعلًا أكّد السعر صفر، ولو لأ اكتب السعر الأول.', v_zero;
    end if;
  end if;

  if v_party is null then
    -- no customer: a plain cash sale, nothing on credit and no collection to record
    v_pay := 'cash';
    v_due := null;
  else
    select credit_allowed, coalesce(nullif(credit_days, 0), 15) into v_credit, v_days
      from parties where id = v_party and type = 'customer';
    if not found then raise exception 'العميل مش موجود'; end if;
    if v_pay = 'credit' and not v_credit then
      raise exception 'العميل مش مسموح له بالآجل';
    end if;
    if v_pay = 'credit' and v_due is null then v_due := v_date + v_days; end if;
  end if;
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
    if app_role() in ('owner', 'accountant') then
      delete from payments where invoice_id = v_id;
    else
      v_paid := null;
    end if;
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    v_qty := coalesce(nullif(v_line->>'qty', '')::numeric, 0);
    continue when v_qty <= 0;
    insert into invoice_lines (invoice_id, product_id, packaging_id, name, cartons, qty, price, total, cost)
    values (
      v_id,
      nullif(v_line->>'product_id', ''),
      nullif(v_line->>'packaging_id', ''),
      coalesce(nullif(v_line->>'name', ''), '—'),
      coalesce(nullif(v_line->>'cartons', '')::numeric, 0),
      v_qty,
      coalesce(nullif(v_line->>'price', '')::numeric, 0),
      coalesce(nullif(v_line->>'total', '')::numeric,
               v_qty * coalesce(nullif(v_line->>'price', '')::numeric, 0)),
      -- the cost as it stands right now, frozen onto the line
      (select v.unit_cost from v_product_cost v
        where v.product_id = nullif(v_line->>'product_id', ''))
    );
  end loop;

  if v_party is not null and v_paid is not null and v_paid > 0 then
    insert into payments (party_id, date, amount, method, van_id, invoice_id, note)
    values (v_party, v_date, v_paid, v_method, v_van, v_id, 'مدفوع على الفاتورة');
  end if;

  if v_order is not null then
    update store_orders set status = 'converted', invoice_id = v_id
     where id = v_order and status <> 'cancelled';
  end if;

  return v_id;
end $$;
