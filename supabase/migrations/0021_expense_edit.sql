-- 0021_expense_edit.sql
-- An expense typed wrong has to be correctable, and the month total has to stay
-- explainable afterwards. So:
--   expenses.updated_at/_by           who last changed it and when
--   expenses.cancelled_at/_by/_reason  a deleted expense stays on the page, marked
--                                      cancelled, and drops out of every total
--   expense_edits                      one row per change: create, update, cancel,
--                                      restore, with the before and after values
-- Writes go through save_expense / cancel_expense / restore_expense so a change can
-- never land without its audit row.
alter table public.expenses
  add column if not exists updated_at    timestamptz,
  add column if not exists updated_by    uuid references public.profiles(id),
  add column if not exists cancelled_at  timestamptz,
  add column if not exists cancelled_by  uuid references public.profiles(id),
  add column if not exists cancel_reason text;

comment on column public.expenses.cancelled_at is
  'a cancelled expense keeps its row so the month total stays explainable; totals skip it';

create table if not exists public.expense_edits (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  action     text not null check (action in ('create', 'update', 'cancel', 'restore')),
  before     jsonb,
  after      jsonb,
  changed_by uuid default auth.uid() references public.profiles(id),
  changed_at timestamptz not null default now()
);
create index if not exists expense_edits_expense_idx on public.expense_edits (expense_id, changed_at desc);

alter table public.expense_edits enable row level security;

-- read: office roles, and a driver only on his own van's expenses. There is no write
-- policy on purpose: the functions below are the only way in.
drop policy if exists exp_edits_read on public.expense_edits;
create policy exp_edits_read on public.expense_edits for select using (
  app_role() in ('owner', 'accountant')
  or (
    app_role() = 'driver'
    and exists (
      select 1 from public.expenses e
       where e.id = expense_id and e.van_id = app_van()
    )
  )
);

-- ------------------------------------------------------------------ save (new or edited)
create or replace function public.save_expense(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_id     uuid := nullif(p->>'id', '')::uuid;
  v_van    uuid := nullif(p->>'van_id', '')::uuid;
  v_before jsonb;
  v_after  jsonb;
  v_amount numeric;
begin
  if v_role not in ('owner', 'accountant', 'driver') then
    raise exception 'مش مسموح لك تسجل أو تعدل مصاريف';
  end if;
  if v_role = 'driver' and v_van is distinct from app_van() then
    raise exception 'المندوب بيسجل مصاريف عربيته بس';
  end if;

  -- new expense
  if v_id is null then
    v_amount := coalesce(nullif(p->>'amount', '')::numeric, 0);
    if v_amount <= 0 then raise exception 'اكتب مبلغ أكبر من صفر'; end if;
    if coalesce(trim(p->>'category'), '') = '' then raise exception 'اكتب البند'; end if;

    insert into public.expenses (date, category, amount, van_id, note, created_by)
    values (
      coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date),
      trim(p->>'category'),
      v_amount,
      v_van,
      nullif(trim(coalesce(p->>'note', '')), ''),
      auth.uid()
    )
    returning id into v_id;

    select to_jsonb(e) into v_after from public.expenses e where e.id = v_id;
    insert into public.expense_edits (expense_id, action, after) values (v_id, 'create', v_after);
    return v_id;
  end if;

  -- edit
  select to_jsonb(e) into v_before from public.expenses e where e.id = v_id for update;
  if v_before is null then raise exception 'المصروف مش موجود'; end if;
  if (v_before->>'cancelled_at') is not null then
    raise exception 'المصروف ملغى — رجّعه الأول وبعدين عدّله';
  end if;
  if v_role = 'driver' and (v_before->>'created_by') is distinct from auth.uid()::text then
    raise exception 'المندوب بيعدل مصاريفه هو بس';
  end if;

  v_amount := coalesce(nullif(p->>'amount', '')::numeric, (v_before->>'amount')::numeric);
  if v_amount <= 0 then raise exception 'اكتب مبلغ أكبر من صفر'; end if;

  update public.expenses
     set date     = coalesce(nullif(p->>'date', '')::date, date),
         category = coalesce(nullif(trim(p->>'category'), ''), category),
         amount   = v_amount,
         van_id   = case when jsonb_exists(p, 'van_id') then v_van else van_id end,
         note     = case when jsonb_exists(p, 'note') then nullif(trim(coalesce(p->>'note', '')), '') else note end,
         updated_at = now(),
         updated_by = auth.uid()
   where id = v_id;

  select to_jsonb(e) into v_after from public.expenses e where e.id = v_id;
  -- an edit that changes nothing is not a change: no audit row for a no-op save
  if v_before - 'updated_at' - 'updated_by' is distinct from v_after - 'updated_at' - 'updated_by' then
    insert into public.expense_edits (expense_id, action, before, after)
    values (v_id, 'update', v_before, v_after);
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------------ cancel (soft delete)
create or replace function public.cancel_expense(p_expense uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_before jsonb;
  v_after  jsonb;
begin
  if v_role not in ('owner', 'accountant') then
    raise exception 'مش مسموح لك تلغي مصروف';
  end if;

  select to_jsonb(e) into v_before from public.expenses e where e.id = p_expense for update;
  if v_before is null then raise exception 'المصروف مش موجود'; end if;
  if (v_before->>'cancelled_at') is not null then return; end if;

  update public.expenses
     set cancelled_at = now(),
         cancelled_by = auth.uid(),
         cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
   where id = p_expense;

  select to_jsonb(e) into v_after from public.expenses e where e.id = p_expense;
  insert into public.expense_edits (expense_id, action, before, after)
  values (p_expense, 'cancel', v_before, v_after);
end $$;

create or replace function public.restore_expense(p_expense uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_before jsonb;
  v_after  jsonb;
begin
  if v_role not in ('owner', 'accountant') then
    raise exception 'مش مسموح لك ترجّع مصروف';
  end if;

  select to_jsonb(e) into v_before from public.expenses e where e.id = p_expense for update;
  if v_before is null then raise exception 'المصروف مش موجود'; end if;
  if (v_before->>'cancelled_at') is null then return; end if;

  update public.expenses
     set cancelled_at = null, cancelled_by = null, cancel_reason = null
   where id = p_expense;

  select to_jsonb(e) into v_after from public.expenses e where e.id = p_expense;
  insert into public.expense_edits (expense_id, action, before, after)
  values (p_expense, 'restore', v_before, v_after);
end $$;

grant execute on function public.save_expense(jsonb) to authenticated;
grant execute on function public.cancel_expense(uuid, text) to authenticated;
grant execute on function public.restore_expense(uuid) to authenticated;
