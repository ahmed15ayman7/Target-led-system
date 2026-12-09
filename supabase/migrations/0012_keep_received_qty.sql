-- 0012_keep_received_qty.sql
-- Editing a factory invoice used to delete every line and re-insert it, which threw
-- away invoice_lines.received_qty. Stock uses received_qty when it is set and falls
-- back to qty when it is not (0005), so an edit silently turned "we received 480 of
-- 500" into "we received 500", and the warehouse balance moved without anyone being
-- told. Editing a price was enough to do it.
--
-- Now an edit keeps the received quantity of every line that survives it, and refuses
-- the edit outright if a line that carries a received quantity would disappear, rather
-- than dropping that fact quietly. A line that never had a received quantity keeps
-- having none: it stays "not disputed", which is what the fallback to qty means.
create or replace function public.save_purchase_invoice(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id      uuid := nullif(p->>'id', '')::uuid;
  v_type    invoice_type := (p->>'type')::invoice_type;
  v_no      text := nullif(p->>'no', '');
  v_party   uuid := nullif(p->>'party_id', '')::uuid;
  v_date    date := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_van     uuid := nullif(p->>'van_id', '')::uuid;
  v_note    text := nullif(p->>'note', '');
  v_line    jsonb;
  v_qty     numeric;
  v_tries   int := 0;
  -- line identity: the item on the line, numbered per item so two lines of the same
  -- item are matched in the order they sit in the invoice
  v_prev    jsonb := '{}'::jsonb;   -- 'item#n' -> received qty, from the invoice as it is
  v_new     jsonb := '{}'::jsonb;   -- 'item#n' -> received qty sent in this edit (or null)
  v_seen    jsonb := '{}'::jsonb;   -- counter while walking the incoming lines
  v_missing text;
  v_key     text;
  v_base    text;
  v_recv    numeric;
  v_n       int;
begin
  if v_type not in ('factory', 'pack') then raise exception 'نوع الفاتورة غلط'; end if;
  if v_party is null then raise exception 'اختار المورد'; end if;

  if v_id is not null then
    -- what the invoice holds now
    select coalesce(jsonb_object_agg(base || '#' || n, rq), '{}'::jsonb)
      into v_prev
      from (
        select coalesce(product_id, packaging_id, 'name:' || name) as base,
               row_number() over (partition by coalesce(product_id, packaging_id, 'name:' || name)
                                  order by ctid) as n,
               received_qty as rq
          from invoice_lines
         where invoice_id = v_id
           and received_qty is not null
      ) s;

    -- what this edit is about to write
    select coalesce(jsonb_object_agg(base || '#' || n, rq), '{}'::jsonb)
      into v_new
      from (
        select coalesce(nullif(x->>'product_id', ''), nullif(x->>'packaging_id', ''),
                        'name:' || coalesce(nullif(x->>'name', ''), '—')) as base,
               row_number() over (partition by coalesce(nullif(x->>'product_id', ''),
                                                        nullif(x->>'packaging_id', ''),
                                                        'name:' || coalesce(nullif(x->>'name', ''), '—'))) as n,
               nullif(x->>'received_qty', '')::numeric as rq
          from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
      ) s;

    -- a line that carries a received quantity may not vanish from the invoice
    select string_agg(distinct nm, '، ')
      into v_missing
      from (
        select l.name as nm,
               coalesce(l.product_id, l.packaging_id, 'name:' || l.name) || '#' ||
               row_number() over (partition by coalesce(l.product_id, l.packaging_id, 'name:' || l.name)
                                  order by l.ctid) as k
          from invoice_lines l
         where l.invoice_id = v_id
           and l.received_qty is not null
      ) s
     where not (v_new ? k);
    if v_missing is not null then
      raise exception 'التعديل ده بيشيل سطر عليه كمية مستلمة (%). الكمية المستلمة حقيقة مسجلة، فمش هتتشال مع السطر. لو السطر مش مطلوب، سجّل الاستلام من جديد على الفاتورة الأول أو راجع الكميات المستلمة قبل الحذف.', v_missing;
    end if;
  end if;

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

    -- carry the received quantity across the rewrite
    v_base := coalesce(nullif(v_line->>'product_id', ''), nullif(v_line->>'packaging_id', ''),
                       'name:' || coalesce(nullif(v_line->>'name', ''), '—'));
    v_n := coalesce((v_seen->>v_base)::int, 0) + 1;
    v_seen := v_seen || jsonb_build_object(v_base, v_n);
    v_key := v_base || '#' || v_n;
    v_recv := coalesce(nullif(v_line->>'received_qty', '')::numeric, (v_prev->>v_key)::numeric);

    insert into invoice_lines (invoice_id, product_id, packaging_id, name, cartons, qty,
                               received_qty, price, total)
    values (
      v_id,
      nullif(v_line->>'product_id', ''),
      nullif(v_line->>'packaging_id', ''),
      coalesce(nullif(v_line->>'name', ''), '—'),
      coalesce(nullif(v_line->>'cartons', '')::numeric, 0),
      v_qty,
      v_recv,
      coalesce(nullif(v_line->>'price', '')::numeric, 0),
      coalesce(nullif(v_line->>'total', '')::numeric,
               v_qty * coalesce(nullif(v_line->>'price', '')::numeric, 0))
    );
  end loop;

  return v_id;
end $$;
