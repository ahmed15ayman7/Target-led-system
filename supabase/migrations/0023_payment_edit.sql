-- 0023_payment_edit.sql
-- A payment typed wrong has to be correctable without destroying it, and the
-- invoice's paid/remaining and the customer's balance have to stay explainable
-- afterwards. So, the same shape as 0021 did for expenses:
--   payments.updated_at/_by      who last changed it and when
--   payment_edits                one row per change: create, update, delete, with
--                                the before and after values and an optional reason
-- Writes go through save_payment / delete_payment so a change can never land
-- without its audit row.
alter table public.payments
  add column if not exists updated_at timestamptz,
  add column if not exists updated_by uuid references public.profiles(id);

comment on column public.payments.updated_at is
  'last edit of this payment; the full before/after history is in payment_edits';

-- payment_id is ON DELETE SET NULL on purpose: a deleted payment must not take its
-- history with it, and the audit row carries the whole old row in `before` anyway.
create table if not exists public.payment_edits (
  id         uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments(id) on delete set null,
  action     text not null check (action in ('create', 'update', 'delete')),
  before     jsonb,
  after      jsonb,
  reason     text,
  changed_by uuid default auth.uid() references public.profiles(id),
  changed_at timestamptz not null default now()
);
-- the payment id goes NULL when a payment is deleted, so the invoice and the party
-- are carried on the audit row too: a deleted collection stays readable on its invoice
alter table public.payment_edits
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null,
  add column if not exists party_id   uuid references public.parties(id)  on delete set null;

create index if not exists payment_edits_payment_idx on public.payment_edits (payment_id, changed_at desc);
create index if not exists payment_edits_invoice_idx on public.payment_edits (invoice_id, changed_at desc);

alter table public.payment_edits enable row level security;

-- read: the office, and a driver on his own van's payments only. There is no write
-- policy on purpose: the functions below are the only way in.
drop policy if exists pay_edits_read on public.payment_edits;
create policy pay_edits_read on public.payment_edits for select using (
  app_role() in ('owner', 'accountant')
  or (
    app_role() = 'driver'
    and coalesce(after->>'van_id', before->>'van_id') = app_van()::text
  )
);

-- ------------------------------------------------------------------ save (new or edited)
create or replace function public.save_payment(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_role    text := coalesce(app_role()::text, '');
  v_id      uuid := nullif(p->>'id', '')::uuid;
  v_party   uuid := nullif(p->>'party_id', '')::uuid;
  v_invoice uuid := nullif(p->>'invoice_id', '')::uuid;
  v_van     uuid := nullif(p->>'van_id', '')::uuid;
  v_amount  numeric := nullif(p->>'amount', '')::numeric;
  v_date    date := nullif(p->>'date', '')::date;
  v_before  jsonb;
  v_after   jsonb;
  v_party_type party_type;
begin
  if v_role not in ('owner', 'accountant', 'driver') then
    raise exception 'مش مسموح لك تسجل أو تعدل دفعات';
  end if;

  -- new payment
  if v_id is null then
    if v_party is null then raise exception 'اختار العميل أو المورد'; end if;
    if v_amount is null or v_amount <= 0 then raise exception 'اكتب مبلغ أكبر من صفر'; end if;

    select type into v_party_type from public.parties where id = v_party;
    if v_party_type is null then raise exception 'الحساب مش موجود'; end if;

    if v_role = 'driver' then
      if v_party_type <> 'customer' then raise exception 'المندوب بيسجل تحصيل من العملاء بس'; end if;
      if v_van is distinct from app_van() then raise exception 'المندوب بيسجل دفعات عربيته بس'; end if;
    end if;

    if v_invoice is not null and not exists (
      select 1 from public.invoices i where i.id = v_invoice and i.party_id = v_party
    ) then
      raise exception 'الفاتورة دي مش على الحساب ده';
    end if;

    insert into public.payments (party_id, date, amount, method, van_id, invoice_id, note, reference, created_by)
    values (
      v_party,
      coalesce(v_date, (now() at time zone 'Africa/Cairo')::date),
      v_amount,
      coalesce(nullif(trim(p->>'method'), ''), 'كاش'),
      v_van,
      v_invoice,
      nullif(trim(coalesce(p->>'note', '')), ''),
      nullif(trim(coalesce(p->>'reference', '')), ''),
      auth.uid()
    )
    returning id into v_id;

    select to_jsonb(pm) into v_after from public.payments pm where pm.id = v_id;
    insert into public.payment_edits (payment_id, action, after, invoice_id, party_id)
    values (v_id, 'create', v_after, v_invoice, v_party);
    return v_id;
  end if;

  -- edit: the payment keeps its id, its invoice and its customer; amount, date,
  -- method, note and reference are what can change.
  select to_jsonb(pm) into v_before from public.payments pm where pm.id = v_id for update;
  if v_before is null then raise exception 'الدفعة مش موجودة'; end if;

  if v_role = 'driver' then
    if (v_before->>'van_id') is distinct from app_van()::text then
      raise exception 'المندوب بيعدل دفعات عربيته بس';
    end if;
  end if;

  if v_amount is not null and v_amount <= 0 then raise exception 'اكتب مبلغ أكبر من صفر'; end if;

  update public.payments
     set amount    = coalesce(v_amount, amount),
         date      = coalesce(v_date, date),
         method    = coalesce(nullif(trim(p->>'method'), ''), method),
         note      = case when jsonb_exists(p, 'note') then nullif(trim(coalesce(p->>'note', '')), '') else note end,
         reference = case when jsonb_exists(p, 'reference') then nullif(trim(coalesce(p->>'reference', '')), '') else reference end,
         updated_at = now(),
         updated_by = auth.uid()
   where id = v_id;

  select to_jsonb(pm) into v_after from public.payments pm where pm.id = v_id;
  -- an edit that changes nothing is not a change: no audit row for a no-op save
  if v_before - 'updated_at' - 'updated_by' is distinct from v_after - 'updated_at' - 'updated_by' then
    insert into public.payment_edits (payment_id, action, before, after, reason, invoice_id, party_id)
    values (
      v_id, 'update', v_before, v_after, nullif(trim(coalesce(p->>'reason', '')), ''),
      nullif(v_before->>'invoice_id', '')::uuid, nullif(v_before->>'party_id', '')::uuid
    );
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------------ delete (with its history)
create or replace function public.delete_payment(p_payment uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_before jsonb;
begin
  if v_role not in ('owner', 'accountant') then
    raise exception 'مش مسموح لك تحذف دفعة';
  end if;

  select to_jsonb(pm) into v_before from public.payments pm where pm.id = p_payment for update;
  if v_before is null then raise exception 'الدفعة مش موجودة'; end if;

  insert into public.payment_edits (payment_id, action, before, reason, invoice_id, party_id)
  values (
    p_payment, 'delete', v_before, nullif(trim(coalesce(p_reason, '')), ''),
    nullif(v_before->>'invoice_id', '')::uuid, nullif(v_before->>'party_id', '')::uuid
  );

  delete from public.payments where id = p_payment;
end $$;

grant execute on function public.save_payment(jsonb) to authenticated;
grant execute on function public.delete_payment(uuid, text) to authenticated;
