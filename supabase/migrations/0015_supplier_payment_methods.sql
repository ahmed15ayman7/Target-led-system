-- 0015: where a supplier wants money. One row per (method, number), so a supplier can
-- list an InstaPay number and a Vodafone Cash number side by side without either being
-- flattened into a generic phone field.

create table if not exists party_payment_methods (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid not null references parties(id) on delete cascade,
  method     text not null check (method in ('instapay','vodafone_cash','bank','other')),
  number     text not null,
  holder     text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists party_payment_methods_party_idx
  on party_payment_methods (party_id, sort_order);

alter table party_payment_methods enable row level security;
grant select, insert, update, delete on party_payment_methods to authenticated;

drop policy if exists party_payment_methods_read on party_payment_methods;
create policy party_payment_methods_read on party_payment_methods for select
  using (app_role() = ANY (ARRAY['owner'::app_role, 'accountant'::app_role, 'warehouse'::app_role]));

drop policy if exists party_payment_methods_office on party_payment_methods;
create policy party_payment_methods_office on party_payment_methods for all
  using (app_role() = ANY (ARRAY['owner'::app_role, 'accountant'::app_role]))
  with check (app_role() = ANY (ARRAY['owner'::app_role, 'accountant'::app_role]));
