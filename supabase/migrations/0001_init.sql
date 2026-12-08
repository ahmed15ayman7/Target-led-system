-- =====================================================================
-- Target — sales & distribution system
-- 0001_init.sql : schema, derived views, helper functions, RLS
-- Rules implemented here are described in docs/02-business-rules.md
-- Roles/permissions are described in docs/03-roles-and-auth.md
-- =====================================================================

-- ---------- enums ----------
create type app_role       as enum ('owner','accountant','warehouse','driver');
create type product_group  as enum ('lamp','panel','other');
create type pack_kind      as enum ('box','carton','other');
create type party_type     as enum ('customer','factory','supplier');
create type invoice_type   as enum ('sale','factory','pack');
create type invoice_status as enum ('new','out','delivered','cancelled');
create type pay_type       as enum ('cash','credit');
create type adjust_kind    as enum ('product','pack');
create type order_status   as enum ('new','converted','cancelled');

-- ---------- users ----------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null,
  phone      text not null unique,              -- E.164: +201xxxxxxxxx
  role       app_role not null default 'driver',
  van_id     uuid,                               -- the driver's van (FK added below)
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- master data ----------
create table public.vans (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  plate       text,
  driver_name text,
  phone       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.profiles add constraint profiles_van_fk foreign key (van_id) references public.vans(id) on delete set null;

create table public.packaging (
  id          text primary key,                  -- k01…
  code        text not null unique,
  name        text not null,
  kind        pack_kind not null default 'box',
  price       numeric(12,2) not null default 0,  -- unit price
  opening_qty numeric(12,2) not null default 0,
  min_stock   numeric(12,2) not null default 0,
  created_at  timestamptz not null default now()
);

create table public.products (
  id              text primary key,              -- p01… (also used in store order messages: [p04])
  code            text not null unique,
  name            text not null,
  "group"         product_group not null default 'lamp',
  per_carton      integer not null check (per_carton > 0),
  factory_price   numeric(12,2) not null default 0,
  wholesale_price numeric(12,2) not null default 0,
  box_id          text references public.packaging(id) on delete set null,
  carton_id       text references public.packaging(id) on delete set null,
  opening_qty     numeric(12,2) not null default 0,  -- opening stock, in the main warehouse (pieces)
  min_stock       numeric(12,2) not null default 0,
  in_store        boolean not null default true,
  active          boolean not null default true,
  image_url       text,
  created_at      timestamptz not null default now()
);

create table public.parties (
  id              uuid primary key default gen_random_uuid(),
  type            party_type not null,
  name            text not null,
  shop            text,
  activity        text,
  phone           text,
  phone2          text,
  area            text,
  address         text,
  landmark        text,
  map_url         text,
  credit_allowed  boolean not null default false,
  credit_limit    numeric(12,2) not null default 0,   -- 0 = no limit
  credit_days     integer not null default 0,         -- 0 = default (15)
  opening_balance numeric(12,2) not null default 0,   -- customer: + they owe us ; supplier: + we owe them
  note            text,
  active          boolean not null default true,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index parties_type_idx on public.parties(type);
create index parties_area_idx on public.parties(area);

create table public.settings (
  key   text primary key,                         -- 'company' → {phone,address,terms}
  value jsonb not null default '{}'::jsonb
);

-- ---------- documents ----------
create table public.store_orders (
  id         text primary key,                    -- order code from the store, e.g. T-MB3K9XQ7
  name       text,
  phone      text,
  area       text,
  note       text,
  lines      jsonb not null default '[]'::jsonb,  -- [{ref:'p04', cartons:3}]
  status     order_status not null default 'new',
  invoice_id uuid,
  created_at timestamptz not null default now()
);

create table public.invoices (
  id         uuid primary key default gen_random_uuid(),
  type       invoice_type not null,
  no         text not null,
  date       date not null default (now() at time zone 'Africa/Cairo')::date,
  party_id   uuid not null references public.parties(id),
  van_id     uuid references public.vans(id),     -- sale: sold from this van; factory: received into this van (rare). null = main warehouse
  pay_type   pay_type not null default 'cash',
  due_date   date,
  discount   numeric(12,2) not null default 0,
  status     invoice_status not null default 'new',
  driver     text,
  note       text,
  order_id   text references public.store_orders(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (type, no),
  check (pay_type = 'cash' or type = 'sale')
);
create index invoices_date_idx  on public.invoices(date);
create index invoices_party_idx on public.invoices(party_id);
create index invoices_van_idx   on public.invoices(van_id);
alter table public.store_orders add constraint store_orders_invoice_fk foreign key (invoice_id) references public.invoices(id) on delete set null;

create table public.invoice_lines (
  id           uuid primary key default gen_random_uuid(),
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  product_id   text references public.products(id),
  packaging_id text references public.packaging(id),
  name         text not null,                     -- snapshot of the item name
  cartons      numeric(12,2) not null default 0,
  qty          numeric(12,2) not null check (qty > 0),   -- pieces
  price        numeric(12,2) not null default 0,         -- per piece
  total        numeric(14,2) not null,                    -- stored (supplier invoices may round)
  check ((product_id is null) <> (packaging_id is null))
);
create index invoice_lines_inv_idx on public.invoice_lines(invoice_id);

create table public.payments (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid not null references public.parties(id),
  date       date not null default (now() at time zone 'Africa/Cairo')::date,
  amount     numeric(12,2) not null check (amount > 0),
  method     text not null default 'كاش',          -- كاش / شيك / تحويل / محفظة
  van_id     uuid references public.vans(id),      -- collected by this van (null = office)
  invoice_id uuid references public.invoices(id) on delete set null,
  note       text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index payments_party_idx on public.payments(party_id);
create index payments_date_idx  on public.payments(date);

create table public.transfers (
  id          uuid primary key default gen_random_uuid(),
  date        date not null default (now() at time zone 'Africa/Cairo')::date,
  from_van_id uuid references public.vans(id),     -- null = main warehouse
  to_van_id   uuid references public.vans(id),     -- null = main warehouse
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  check (from_van_id is distinct from to_van_id)
);
create table public.transfer_lines (
  id          uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.transfers(id) on delete cascade,
  product_id  text not null references public.products(id),
  name        text not null,
  cartons     numeric(12,2) not null default 0,
  qty         numeric(12,2) not null check (qty > 0)
);

create table public.adjustments (                 -- stock counts (جرد)
  id           uuid primary key default gen_random_uuid(),
  date         date not null default (now() at time zone 'Africa/Cairo')::date,
  kind         adjust_kind not null,
  van_id       uuid references public.vans(id),    -- product location (null = main)
  product_id   text references public.products(id),
  packaging_id text references public.packaging(id),
  delta        numeric(12,2) not null,
  note         text not null default 'جرد',
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  check ((kind = 'product' and product_id is not null and packaging_id is null)
      or (kind = 'pack' and packaging_id is not null and product_id is null and van_id is null))
);

create table public.expenses (
  id         uuid primary key default gen_random_uuid(),
  date       date not null default (now() at time zone 'Africa/Cairo')::date,
  category   text not null,
  amount     numeric(12,2) not null check (amount > 0),
  van_id     uuid references public.vans(id),
  note       text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses(date);

create table public.van_log (                      -- manual movements of the van
  id         uuid primary key default gen_random_uuid(),
  van_id     uuid not null references public.vans(id),
  date       date not null,
  time       time not null,
  kind       text not null,                        -- خروج من المخزن، وصول عند عميل، …
  party_id   uuid references public.parties(id),
  place      text,
  note       text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index van_log_day_idx on public.van_log(van_id, date);

create table public.van_days (                     -- day closing per van
  van_id      uuid not null references public.vans(id),
  date        date not null,
  driver_name text,
  odo_start   numeric(10,1),
  odo_end     numeric(10,1),
  cash_handed numeric(12,2),
  note        text,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (van_id, date)
);

create table public.quotes (
  id         uuid primary key default gen_random_uuid(),
  no         text not null unique,                 -- Q-0001
  date       date not null,
  valid_days integer not null default 15,
  party_id   uuid references public.parties(id) on delete set null,
  customer   jsonb not null default '{}'::jsonb,   -- {name, phone, area}
  lines      jsonb not null default '[]'::jsonb,   -- [{ref,code,name,group,perCarton,price,cartons}]
  with_qty   boolean not null default false,
  discount   numeric(12,2) not null default 0,
  note       text,
  total      numeric(14,2) not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Derived numbers (never stored as counters)
-- =====================================================================

create view public.v_invoice_totals with (security_invoker = true) as
select i.id as invoice_id,
       coalesce(sum(l.total),0)                    as subtotal,
       coalesce(sum(l.total),0) - i.discount       as total,
       coalesce(sum(l.cartons),0)                  as cartons,
       coalesce(sum(l.qty),0)                      as pieces
from public.invoices i
left join public.invoice_lines l on l.invoice_id = i.id
group by i.id;

-- every product movement, one row each. van_id null = main warehouse
create view public.v_product_moves with (security_invoker = true) as
  select p.id as product_id, null::uuid as van_id, p.opening_qty as qty, null::date as date, 'opening'::text as source
    from public.products p where p.opening_qty <> 0
  union all
  select l.product_id, i.van_id, l.qty, i.date, 'factory'
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'factory' and i.status <> 'cancelled' and l.product_id is not null
  union all
  select l.product_id, i.van_id, -l.qty, i.date, 'sale'
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'sale' and i.status <> 'cancelled'
  union all
  select tl.product_id, t.from_van_id, -tl.qty, t.date, 'transfer_out'
    from public.transfer_lines tl join public.transfers t on t.id = tl.transfer_id
  union all
  select tl.product_id, t.to_van_id, tl.qty, t.date, 'transfer_in'
    from public.transfer_lines tl join public.transfers t on t.id = tl.transfer_id
  union all
  select a.product_id, a.van_id, a.delta, a.date, 'adjustment'
    from public.adjustments a where a.kind = 'product';

-- stock per product per location
create view public.v_product_stock with (security_invoker = true) as
select product_id, van_id, sum(qty) as qty
from public.v_product_moves
group by product_id, van_id;

-- packaging stock: opening + purchases − consumed by factory invoices ± counts
create view public.v_packaging_stock with (security_invoker = true) as
with moves as (
  select k.id as packaging_id, k.opening_qty as qty from public.packaging k
  union all
  select l.packaging_id, l.qty
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
   where i.type = 'pack' and i.status <> 'cancelled' and l.packaging_id is not null
  union all   -- one box per piece
  select p.box_id, -l.qty
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id join public.products p on p.id = l.product_id
   where i.type = 'factory' and i.status <> 'cancelled' and p.box_id is not null
  union all   -- cartons as written, else ceil(qty / per_carton)
  select p.carton_id, -(case when l.cartons > 0 then l.cartons else ceil(l.qty / p.per_carton) end)
    from public.invoice_lines l join public.invoices i on i.id = l.invoice_id join public.products p on p.id = l.product_id
   where i.type = 'factory' and i.status <> 'cancelled' and p.carton_id is not null
  union all
  select a.packaging_id, a.delta from public.adjustments a where a.kind = 'pack'
)
select packaging_id, sum(qty) as qty from moves group by packaging_id;

-- unit cost = factory price + box + carton share
create view public.v_product_cost with (security_invoker = true) as
select p.id as product_id,
       coalesce(b.price,0) + coalesce(c.price,0) / p.per_carton                     as pack_cost,
       p.factory_price + coalesce(b.price,0) + coalesce(c.price,0) / p.per_carton   as unit_cost
from public.products p
left join public.packaging b on b.id = p.box_id
left join public.packaging c on c.id = p.carton_id;

-- balance per party: opening + invoices (not cancelled) − payments
create view public.v_party_balance with (security_invoker = true) as
select pt.id as party_id,
       pt.opening_balance
       + coalesce((select sum(t.total) from public.invoices i join public.v_invoice_totals t on t.invoice_id = i.id
                    where i.party_id = pt.id and i.status <> 'cancelled'),0)
       - coalesce((select sum(amount) from public.payments where party_id = pt.id),0) as balance,
       greatest(
         (select max(date) from public.invoices where party_id = pt.id and status <> 'cancelled'),
         (select max(date) from public.payments where party_id = pt.id)) as last_deal
from public.parties pt;

-- products without cost columns: for drivers and for the public store
create view public.products_public as
select id, code, name, "group", per_carton, wholesale_price, in_store, active, image_url
from public.products
where active;

-- =====================================================================
-- Helpers
-- =====================================================================

create or replace function public.app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.app_van() returns uuid
language sql stable security definer set search_path = public as $$
  select van_id from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid() and active)
$$;

-- next document number: S-0001 / F-0001 / K-0001 / Q-0001
create or replace function public.next_doc_no(prefix text) returns text
language sql stable set search_path = public as $$
  select prefix || '-' || lpad((coalesce(max(nullif(regexp_replace(no, '\D', '', 'g'), '')::int), 0) + 1)::text, 4, '0')
  from (
    select no from public.invoices
     where type = case prefix when 'S' then 'sale'::invoice_type when 'F' then 'factory'::invoice_type when 'K' then 'pack'::invoice_type end
    union all
    select no from public.quotes where prefix = 'Q'
  ) x
$$;

-- open (unpaid) sale invoices of a customer, FIFO: payments settle the oldest debt first
create or replace function public.open_invoices(p_party uuid)
returns table (invoice_id uuid, no text, date date, due date, total numeric, rest numeric)
language plpgsql stable set search_path = public as $$
declare
  paid numeric; op numeric; r record; cover numeric;
begin
  select coalesce(sum(amount),0) into paid from payments where party_id = p_party;
  select opening_balance into op from parties where id = p_party;
  if op < 0 then paid := paid - op; op := 0; end if;
  paid := paid - least(paid, op);
  for r in
    select i.id, i.no, i.date, i.pay_type, i.due_date, t.total, pt.credit_days
      from invoices i join v_invoice_totals t on t.invoice_id = i.id join parties pt on pt.id = i.party_id
     where i.party_id = p_party and i.type = 'sale' and i.status <> 'cancelled'
     order by i.date, i.created_at
  loop
    cover := least(paid, r.total); paid := paid - cover;
    if r.total - cover > 0.009 then
      invoice_id := r.id; no := r.no; date := r.date; total := r.total; rest := round(r.total - cover, 2);
      due := coalesce(r.due_date, case when r.pay_type = 'credit' then r.date + r.credit_days else r.date end);
      return next;
    end if;
  end loop;
end $$;

-- public store: anyone can submit an order (no login). Validates refs and quantities.
create or replace function public.submit_store_order(p_code text, p_name text, p_phone text, p_area text, p_note text, p_lines jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare clean jsonb;
begin
  if p_code !~ '^T-[A-Z0-9]{4,12}$' then raise exception 'bad code'; end if;
  if coalesce(length(p_name),0) = 0 or length(regexp_replace(coalesce(p_phone,''), '\D', '', 'g')) < 10 then raise exception 'name and phone required'; end if;
  select jsonb_agg(jsonb_build_object('ref', e->>'ref', 'cartons', (e->>'cartons')::int))
    into clean
    from jsonb_array_elements(p_lines) e
   where exists (select 1 from products p where p.id = e->>'ref' and p.active and p.in_store)
     and (e->>'cartons') ~ '^\d{1,4}$' and (e->>'cartons')::int > 0;
  if clean is null then raise exception 'no valid lines'; end if;
  insert into store_orders(id, name, phone, area, note, lines)
  values (p_code, left(p_name,120), left(p_phone,20), left(p_area,120), left(p_note,500), clean)
  on conflict (id) do nothing;
  return p_code;
end $$;

-- keep invoices.updated_at fresh
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger invoices_touch before update on public.invoices for each row execute function public.touch_updated_at();

-- =====================================================================
-- Row Level Security
-- =====================================================================

alter table public.profiles       enable row level security;
alter table public.vans           enable row level security;
alter table public.packaging      enable row level security;
alter table public.products       enable row level security;
alter table public.parties        enable row level security;
alter table public.settings       enable row level security;
alter table public.store_orders   enable row level security;
alter table public.invoices       enable row level security;
alter table public.invoice_lines  enable row level security;
alter table public.payments       enable row level security;
alter table public.transfers      enable row level security;
alter table public.transfer_lines enable row level security;
alter table public.adjustments    enable row level security;
alter table public.expenses       enable row level security;
alter table public.van_log        enable row level security;
alter table public.van_days       enable row level security;
alter table public.quotes         enable row level security;

-- profiles: everyone reads own row, owner manages all
create policy profiles_self   on public.profiles for select using (id = auth.uid() or app_role() = 'owner');
create policy profiles_owner  on public.profiles for all    using (app_role() = 'owner') with check (app_role() = 'owner');

-- master data: all staff read; office roles write
create policy vans_read   on public.vans      for select using (is_staff());
create policy vans_write  on public.vans      for all    using (app_role() in ('owner','accountant','warehouse')) with check (app_role() in ('owner','accountant','warehouse'));
create policy pack_read   on public.packaging for select using (app_role() in ('owner','accountant','warehouse'));
create policy pack_write  on public.packaging for all    using (app_role() in ('owner','accountant','warehouse')) with check (app_role() in ('owner','accountant','warehouse'));
create policy prod_read   on public.products  for select using (app_role() in ('owner','accountant','warehouse'));   -- drivers use products_public
create policy prod_write  on public.products  for all    using (app_role() in ('owner','accountant')) with check (app_role() in ('owner','accountant'));
create policy set_read    on public.settings  for select using (is_staff());
create policy set_write   on public.settings  for all    using (app_role() in ('owner','accountant')) with check (app_role() in ('owner','accountant'));

-- parties: staff read customers; suppliers only office roles; drivers may add/edit customers but not credit terms (enforce credit fields in the server action)
create policy parties_read on public.parties for select
  using (app_role() in ('owner','accountant','warehouse') or (app_role() = 'driver' and type = 'customer'));
create policy parties_office on public.parties for all
  using (app_role() in ('owner','accountant')) with check (app_role() in ('owner','accountant'));
create policy parties_driver_ins on public.parties for insert
  with check (app_role() = 'driver' and type = 'customer' and credit_allowed = false and opening_balance = 0);

-- invoices
create policy inv_read on public.invoices for select using (
  app_role() in ('owner','accountant')
  or (app_role() = 'warehouse' and type in ('factory','pack'))
  or (app_role() = 'driver' and type = 'sale' and van_id = app_van()));
create policy inv_office on public.invoices for insert with check (
  app_role() in ('owner','accountant')
  or (app_role() = 'warehouse' and type in ('factory','pack'))
  or (app_role() = 'driver' and type = 'sale' and van_id = app_van()));
create policy inv_update on public.invoices for update using (
  app_role() in ('owner','accountant')
  or (app_role() = 'warehouse' and type in ('factory','pack'))
  or (app_role() = 'driver' and type = 'sale' and van_id = app_van() and created_by = auth.uid()
      and date = (now() at time zone 'Africa/Cairo')::date))
  with check (app_role() in ('owner','accountant','warehouse') or van_id = app_van());
create policy inv_delete on public.invoices for delete using (app_role() = 'owner');

create policy lines_all on public.invoice_lines for all
  using (exists (select 1 from public.invoices i where i.id = invoice_id))   -- visible/editable iff the parent is (RLS applies inside)
  with check (exists (select 1 from public.invoices i where i.id = invoice_id));

-- payments
create policy pay_read on public.payments for select using (
  app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()));
create policy pay_insert on public.payments for insert with check (
  app_role() in ('owner','accountant')
  or (app_role() = 'driver' and van_id = app_van()
      and exists (select 1 from public.parties p where p.id = party_id and p.type = 'customer')));
create policy pay_update on public.payments for update using (app_role() in ('owner','accountant')) with check (app_role() in ('owner','accountant'));
create policy pay_delete on public.payments for delete using (app_role() = 'owner');

-- transfers
create policy tr_read on public.transfers for select using (
  app_role() in ('owner','accountant','warehouse')
  or (app_role() = 'driver' and app_van() in (from_van_id, to_van_id)));
create policy tr_write on public.transfers for all
  using (app_role() in ('owner','accountant','warehouse')) with check (app_role() in ('owner','accountant','warehouse'));
create policy trl_all on public.transfer_lines for all
  using (exists (select 1 from public.transfers t where t.id = transfer_id))
  with check (app_role() in ('owner','accountant','warehouse'));

-- stock counts
create policy adj_read on public.adjustments for select using (
  app_role() in ('owner','accountant','warehouse') or (app_role() = 'driver' and van_id = app_van()));
create policy adj_insert on public.adjustments for insert with check (
  app_role() in ('owner','warehouse') or (app_role() = 'driver' and kind = 'product' and van_id = app_van()));
create policy adj_delete on public.adjustments for delete using (app_role() = 'owner');

-- expenses
create policy exp_read on public.expenses for select using (
  app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()));
create policy exp_write on public.expenses for all
  using (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van() and created_by = auth.uid()))
  with check (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()));

-- van log & day closing
create policy log_read on public.van_log for select using (
  app_role() in ('owner','accountant','warehouse') or (app_role() = 'driver' and van_id = app_van()));
create policy log_write on public.van_log for all
  using (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()))
  with check (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()));
create policy day_read on public.van_days for select using (
  app_role() in ('owner','accountant','warehouse') or (app_role() = 'driver' and van_id = app_van()));
create policy day_write on public.van_days for all
  using (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()))
  with check (app_role() in ('owner','accountant') or (app_role() = 'driver' and van_id = app_van()));

-- store orders: staff work them; the public inserts only through submit_store_order()
create policy ord_read  on public.store_orders for select using (app_role() in ('owner','accountant','warehouse','driver'));
create policy ord_write on public.store_orders for update using (app_role() in ('owner','accountant','driver')) with check (true);
create policy ord_del   on public.store_orders for delete using (app_role() = 'owner');

-- quotes
create policy q_all on public.quotes for all
  using (app_role() in ('owner','accountant','driver')) with check (app_role() in ('owner','accountant','driver'));

-- grants (Supabase roles)
grant select on public.products_public to anon, authenticated;
grant execute on function public.submit_store_order(text,text,text,text,text,jsonb) to anon, authenticated;
revoke all on public.products_public from public;
