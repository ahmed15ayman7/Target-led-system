-- 0018_receipt_confirm.sql
-- A purchase is received when the goods physically arrive, not when the invoice is
-- typed. So:
--   invoices.received_confirmed_at / _by   who confirmed the receipt and when
--   confirm_purchase_receipt(invoice)      take every invoiced quantity as received,
--                                          stamp it, and let stock count it
--   unconfirm_purchase_receipt(invoice)    reverse that: stock stops counting it
-- Stock is derived from v_product_moves / v_packaging_stock, so confirming adds
-- nothing twice: pressing the button again is a no-op, and a second press cannot
-- double-post the goods.
alter table public.invoices
  add column if not exists received_confirmed_at timestamptz,
  add column if not exists received_confirmed_by uuid references public.profiles(id);

comment on column public.invoices.received_confirmed_at is
  'when the receipt of a purchase was confirmed (stock starts counting it)';

create or replace function public.confirm_purchase_receipt(p_invoice uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_type      invoice_type;
  v_confirmed boolean;
  v_at        timestamptz;
begin
  if coalesce(app_role()::text, '') not in ('owner', 'accountant', 'warehouse') then
    raise exception 'مش مسموح لك تأكيد الاستلام';
  end if;
  select type, received_confirmed, received_confirmed_at
    into v_type, v_confirmed, v_at
    from public.invoices where id = p_invoice for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if v_type <> 'factory' then raise exception 'تأكيد الاستلام لفواتير الشراء بس'; end if;

  -- already received: report the stamp that is already there and post nothing
  if v_confirmed then return v_at; end if;

  -- the goods that arrived are exactly the invoiced quantities
  update public.invoice_lines set received_qty = qty where invoice_id = p_invoice;
  update public.invoices
     set received_confirmed = true,
         received_confirmed_at = now(),
         received_confirmed_by = auth.uid()
   where id = p_invoice
   returning received_confirmed_at into v_at;
  return v_at;
end $$;

create or replace function public.unconfirm_purchase_receipt(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_type      invoice_type;
  v_confirmed boolean;
  v_disputed  int;
begin
  if coalesce(app_role()::text, '') not in ('owner', 'accountant', 'warehouse') then
    raise exception 'مش مسموح لك تلغي تأكيد الاستلام';
  end if;
  select type, received_confirmed into v_type, v_confirmed
    from public.invoices where id = p_invoice for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if v_type <> 'factory' then raise exception 'تأكيد الاستلام لفواتير الشراء بس'; end if;
  if not v_confirmed then return; end if;

  -- a line whose received quantity differs from its invoice quantity is a recorded
  -- dispute (0005/0007), not something this button may erase
  select count(*) into v_disputed
    from public.invoice_lines
   where invoice_id = p_invoice and received_qty is not null and received_qty <> qty;
  if v_disputed > 0 then
    raise exception 'في % سطر كمية مستلمة مختلفة عن المفوترة. ده استلام متنازع عليه ومش هيتشال بتأكيد الاستلام.', v_disputed;
  end if;

  update public.invoice_lines set received_qty = null where invoice_id = p_invoice;
  update public.invoices
     set received_confirmed = false, received_confirmed_at = null, received_confirmed_by = null
   where id = p_invoice;
end $$;

grant execute on function public.confirm_purchase_receipt(uuid) to authenticated;
grant execute on function public.unconfirm_purchase_receipt(uuid) to authenticated;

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
  v_confirmed boolean;
  v_qty_moved boolean;
begin
  if v_type not in ('factory', 'pack') then raise exception 'نوع الفاتورة غلط'; end if;
  if v_party is null then raise exception 'اختار المورد'; end if;

  if v_id is not null then
    -- A confirmed receipt has already moved stock with these quantities. Editing a
    -- quantity here would move stock again behind the warehouse's back, so the
    -- quantities are frozen until the receipt is un-confirmed. Price, note and date
    -- stay editable.
    select received_confirmed into v_confirmed from invoices where id = v_id and type = v_type;
    if v_confirmed then
      with cur as (
        select coalesce(product_id::text, packaging_id::text, 'name:' || name) as k, qty
          from invoice_lines where invoice_id = v_id
      ), incoming as (
        select coalesce(nullif(x->>'product_id', ''), nullif(x->>'packaging_id', ''),
                        'name:' || coalesce(nullif(x->>'name', ''), '—')) as k,
               coalesce(nullif(x->>'qty', '')::numeric, 0) as qty
          from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
         where coalesce(nullif(x->>'qty', '')::numeric, 0) > 0
      )
      select exists(
        select 1 from (select * from cur except select * from incoming) a
        union all
        select 1 from (select * from incoming except select * from cur) b
      ) into v_qty_moved;
      if v_qty_moved then
        raise exception 'الفاتورة دي اتأكد استلامها، وكمياتها هي اللي حركت المخزن. مينفعش تتغير وهي مؤكدة — الغِ تأكيد الاستلام الأول لو الكميات فعلًا غلط.';
      end if;
    end if;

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
        insert into invoices (type, no, date, party_id, van_id, pay_type, status, note, received_confirmed)
        values (v_type, v_no, v_date, v_party, v_van, 'cash', 'delivered', v_note, v_type <> 'factory')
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
