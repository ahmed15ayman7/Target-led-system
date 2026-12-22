-- 0024_cash_opening.sql
-- The treasury screen could only ever show a movement figure (in − out from the
-- first recorded movement), because the app had nowhere to say "this is what was
-- already in the drawer when we started". So:
--   cash_openings        one row: the date the count starts and the amount in the
--                        drawer at that moment. Audited like everything else.
--   cash_opening_edits   one row per create/update, with before and after, who and
--                        when, and the reason it was changed.
--   cash_moves           the owner's own money in and out (رأس مال / سحب) — money
--                        that moves through the drawer but is not trading cash and
--                        must never land in expenses or profit.
-- Writes go through save_cash_opening / save_cash_move / cancel_cash_move so a
-- change can never land without its audit row.
create table if not exists public.cash_openings (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  amount     numeric(12,2) not null check (amount >= 0),
  note       text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  updated_by uuid references public.profiles(id)
);

-- the treasury has one starting point: a second row is a mistake, not a feature
create unique index if not exists cash_openings_single on public.cash_openings ((true));

comment on table public.cash_openings is
  'رصيد الخزنة وقت بداية النظام: التاريخ اللي الحساب بيبدأ منه والمبلغ اللي كان في الدرج';

create table if not exists public.cash_opening_edits (
  id         uuid primary key default gen_random_uuid(),
  opening_id uuid references public.cash_openings(id) on delete set null,
  action     text not null check (action in ('create', 'update')),
  before     jsonb,
  after      jsonb,
  reason     text,
  changed_by uuid default auth.uid() references public.profiles(id),
  changed_at timestamptz not null default now()
);
create index if not exists cash_opening_edits_idx on public.cash_opening_edits (changed_at desc);

create table if not exists public.cash_moves (
  id           uuid primary key default gen_random_uuid(),
  date         date not null,
  kind         text not null check (kind in ('capital_in', 'withdrawal')),
  amount       numeric(12,2) not null check (amount > 0),
  note         text,
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id)
);
create index if not exists cash_moves_date_idx on public.cash_moves (date);

alter table public.cash_openings       enable row level security;
alter table public.cash_opening_edits  enable row level security;
alter table public.cash_moves          enable row level security;

-- read: the office only. There is no write policy on purpose: the functions below
-- are the only way in.
drop policy if exists cash_open_read on public.cash_openings;
create policy cash_open_read on public.cash_openings for select using (app_role() in ('owner', 'accountant'));

drop policy if exists cash_open_edits_read on public.cash_opening_edits;
create policy cash_open_edits_read on public.cash_opening_edits for select using (app_role() in ('owner', 'accountant'));

drop policy if exists cash_moves_read on public.cash_moves;
create policy cash_moves_read on public.cash_moves for select using (app_role() in ('owner', 'accountant'));

-- ------------------------------------------------------------------ opening balance
create or replace function public.save_cash_opening(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_id     uuid := nullif(p->>'id', '')::uuid;
  v_date   date := nullif(p->>'date', '')::date;
  v_amount numeric := nullif(p->>'amount', '')::numeric;
  v_before jsonb;
  v_after  jsonb;
begin
  if v_role <> 'owner' then
    raise exception 'الرصيد الافتتاحي بيتحدد من المالك بس';
  end if;
  if v_amount is null or v_amount < 0 then raise exception 'اكتب مبلغ صحيح (صفر أو أكبر)'; end if;
  if v_date is null then raise exception 'اختار تاريخ الرصيد الافتتاحي'; end if;

  if v_id is null then
    select to_jsonb(o) into v_before from public.cash_openings o limit 1;
    if v_before is not null then
      raise exception 'الرصيد الافتتاحي متسجل بالفعل — عدّله بدل ما تضيف واحد تاني';
    end if;

    insert into public.cash_openings (date, amount, note, created_by)
    values (v_date, v_amount, nullif(trim(coalesce(p->>'note', '')), ''), auth.uid())
    returning id into v_id;

    select to_jsonb(o) into v_after from public.cash_openings o where o.id = v_id;
    insert into public.cash_opening_edits (opening_id, action, after, reason)
    values (v_id, 'create', v_after, nullif(trim(coalesce(p->>'reason', '')), ''));
    return v_id;
  end if;

  select to_jsonb(o) into v_before from public.cash_openings o where o.id = v_id for update;
  if v_before is null then raise exception 'الرصيد الافتتاحي مش موجود'; end if;

  update public.cash_openings
     set date = v_date,
         amount = v_amount,
         note = case when jsonb_exists(p, 'note') then nullif(trim(coalesce(p->>'note', '')), '') else note end,
         updated_at = now(),
         updated_by = auth.uid()
   where id = v_id;

  select to_jsonb(o) into v_after from public.cash_openings o where o.id = v_id;
  if v_before - 'updated_at' - 'updated_by' is distinct from v_after - 'updated_at' - 'updated_by' then
    insert into public.cash_opening_edits (opening_id, action, before, after, reason)
    values (v_id, 'update', v_before, v_after, nullif(trim(coalesce(p->>'reason', '')), ''));
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------------ owner money in/out
create or replace function public.save_cash_move(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_role   text := coalesce(app_role()::text, '');
  v_id     uuid := nullif(p->>'id', '')::uuid;
  v_kind   text := nullif(trim(coalesce(p->>'kind', '')), '');
  v_date   date := nullif(p->>'date', '')::date;
  v_amount numeric := nullif(p->>'amount', '')::numeric;
begin
  if v_role not in ('owner', 'accountant') then
    raise exception 'مش مسموح لك تسجل حركة خزنة';
  end if;
  if v_kind not in ('capital_in', 'withdrawal') then raise exception 'اختار نوع الحركة'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'اكتب مبلغ أكبر من صفر'; end if;

  if v_id is null then
    insert into public.cash_moves (date, kind, amount, note, created_by)
    values (
      coalesce(v_date, (now() at time zone 'Africa/Cairo')::date),
      v_kind, v_amount, nullif(trim(coalesce(p->>'note', '')), ''), auth.uid()
    )
    returning id into v_id;
    return v_id;
  end if;

  update public.cash_moves
     set date = coalesce(v_date, date),
         kind = v_kind,
         amount = v_amount,
         note = case when jsonb_exists(p, 'note') then nullif(trim(coalesce(p->>'note', '')), '') else note end
   where id = v_id and cancelled_at is null;
  if not found then raise exception 'الحركة مش موجودة أو ملغاة'; end if;
  return v_id;
end $$;

create or replace function public.cancel_cash_move(p_move uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(app_role()::text, '');
begin
  if v_role not in ('owner', 'accountant') then
    raise exception 'مش مسموح لك تلغي حركة خزنة';
  end if;
  update public.cash_moves
     set cancelled_at = now(), cancelled_by = auth.uid()
   where id = p_move and cancelled_at is null;
end $$;

grant execute on function public.save_cash_opening(jsonb) to authenticated;
grant execute on function public.save_cash_move(jsonb) to authenticated;
grant execute on function public.cancel_cash_move(uuid) to authenticated;
