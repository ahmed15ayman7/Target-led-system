-- 0013: catalogue order = the order of the factory invoice he sent (F-0001).
-- Lists of products (price list, stock, invoice line pickers) follow this instead of the code.
-- The three lines he removed from the invoice keep their slots, so nothing shifts.
-- New products are appended at the end by the trigger below.

alter table products add column if not exists sort_order integer;

with seq(id, ord) as (values
  ('p09', 10), ('p15', 20), ('p14', 30), ('p17', 40), ('p16', 50), ('p12', 60),
  ('p11', 70), ('p21', 80), ('p18', 90), ('p13',100), ('p10',110), ('p22',120),
  ('p20',130), ('p19',140), ('p05',150), ('p06',160), ('p07',170), ('p08',180),
  ('p04',190), ('p03',200), ('p01',210), ('p02',220)
)
update products p set sort_order = seq.ord from seq where p.id = seq.id;

-- anything the invoice did not name goes after it, in code order
with rest as (
  select id, row_number() over (order by code) as rn
    from products where sort_order is null
)
update products p set sort_order = 220 + rest.rn * 10 from rest where p.id = rest.id;

create or replace function products_sort_order_next() returns trigger
language plpgsql as $$
begin
  if new.sort_order is null then
    select coalesce(max(sort_order), 0) + 10 into new.sort_order from products;
  end if;
  return new;
end $$;

drop trigger if exists products_sort_order_next on products;
create trigger products_sort_order_next before insert on products
  for each row execute function products_sort_order_next();

create index if not exists products_sort_order_idx on products (sort_order);

-- drivers read products_public; it needs the same column
create or replace view products_public as
  select id, code, name, "group", per_carton, wholesale_price, in_store, active, image_url, sort_order
    from products
   where active;
