-- F-0001, step 2: the carton-count correction plus the three lines he is removing.
-- Dry run by default (BEGIN ... ROLLBACK). Apply only after he approves.
--
-- Carton correction he confirmed: 20W 5 x 50 = 250, 35W 8 x 30 = 240, 50W 12 x 20 = 240,
-- and the 50W product carton holds 20 lamps.
-- Later: بلفونيرة 30 وات خارج معدن 3 حركة (p17) is 4 cartons of 20, not 5 cartons of 15,
-- so 80 pieces x 85 = 6,800, and that product's carton holds 20.
-- Then two carton counts he corrected with the pack counts unchanged: لمبة 12 وات أبيض (p05)
-- is 5 cartons not 10, لمبة 9 وات أبيض (p04) is 7 cartons not 10.
-- Lines he removes: زجاجي (p19), بلفونيرة 20 وات خارج معدن أبيض (p14),
-- بلفونيرة 30 وات خارج معدن أبيض (p16).
-- received_qty is never touched here; the guard refuses if any exists or if the invoice
-- has already been confirmed as received, because then the lines are already in stock.

\set ON_ERROR_STOP on

begin;

do $$
declare
  v_conf boolean;
  v_recv int;
  v_bad  int;
  v_hits int;
begin
  select i.received_confirmed into v_conf from invoices i where i.no = 'F-0001';
  if v_conf is null then
    raise exception 'F-0001 not found; nothing applied';
  end if;
  if v_conf then
    raise exception 'F-0001 is already confirmed as received; nothing applied';
  end if;

  select count(*) into v_recv
    from invoice_lines l join invoices i on i.id = l.invoice_id
   where i.no = 'F-0001' and l.received_qty is not null;
  if v_recv > 0 then
    raise exception 'F-0001 has % line(s) carrying a received quantity; nothing applied', v_recv;
  end if;

  select count(*) into v_hits
    from invoice_lines l join invoices i on i.id = l.invoice_id
   where i.no = 'F-0001'
     and l.product_id in ('p04','p05','p06','p07','p08','p17','p19','p14','p16');
  if v_hits <> 9 then
    raise exception 'expected 9 target lines on F-0001, found %; nothing applied', v_hits;
  end if;

  select count(*) into v_bad
    from invoice_lines l join invoices i on i.id = l.invoice_id
   where i.no = 'F-0001'
     and ((l.product_id = 'p06' and not (l.cartons = 10 and l.qty = 200))
       or (l.product_id = 'p07' and not (l.cartons = 10 and l.qty = 200))
       or (l.product_id = 'p08' and not (l.cartons = 10 and l.qty = 120))
       or (l.product_id = 'p17' and not (l.cartons = 5 and l.qty = 75 and l.total = 6375))
       or (l.product_id = 'p05' and not (l.cartons = 10 and l.qty = 500 and l.total = 9750))
       or (l.product_id = 'p04' and not (l.cartons = 10 and l.qty = 500 and l.total = 8500))
       or (l.product_id = 'p19' and not (l.cartons = 5 and l.qty = 250 and l.total = 6500))
       or (l.product_id = 'p14' and not (l.cartons = 5 and l.qty = 100 and l.total = 6000))
       or (l.product_id = 'p16' and not (l.cartons = 5 and l.qty = 75 and l.total = 5850)));
  if v_bad > 0 then
    raise exception 'F-0001 lines are not in the expected state; nothing applied';
  end if;
end $$;

-- price-list rows before the edit
select p.code, p.per_carton, round(v.pack_cost, 2) as packaging, round(v.unit_cost, 2) as cost,
       round(v.profit_piece, 2) as profit_piece, v.profit_pct, v.carton_price
  from v_product_cost v join products p on p.id = v.product_id
 where v.product_id in ('p04','p05','p08','p17')
 order by v.product_id;

update invoice_lines l
   set cartons = v.cartons,
       qty     = v.qty,
       total   = v.qty * l.price
  from (values ('p06', 5::numeric, 250::numeric),
               ('p07', 8::numeric, 240::numeric),
               ('p08', 12::numeric, 240::numeric),
               ('p17', 4::numeric, 80::numeric),
               ('p05', 5::numeric, 250::numeric),
               ('p04', 7::numeric, 350::numeric)) as v(pid, cartons, qty)
 where l.product_id = v.pid
   and l.invoice_id = (select id from invoices where no = 'F-0001');

update products set per_carton = 20 where id = 'p08' and per_carton = 12;
update products set per_carton = 20 where id = 'p17' and per_carton = 15;

delete from invoice_lines l
 where l.invoice_id = (select id from invoices where no = 'F-0001')
   and l.product_id in ('p19','p14','p16');

-- the document after the edit
select i.no, i.status, i.received_confirmed,
       (select count(*) from invoice_lines where invoice_id = i.id) as lines,
       (select sum(total) from invoice_lines where invoice_id = i.id) as invoice_total,
       (select coalesce(sum(amount), 0) from payments where invoice_id = i.id) as paid,
       (select sum(total) from invoice_lines where invoice_id = i.id)
         - coalesce((select sum(amount) from payments where invoice_id = i.id), 0) as balance
  from invoices i where i.no = 'F-0001';

-- the three corrected lines
select product_id, cartons, qty, price, total, received_qty
  from invoice_lines
 where invoice_id = (select id from invoices where no = 'F-0001')
   and product_id in ('p04','p05','p06','p07','p08','p17')
 order by product_id;

-- the three removed products must be gone from the invoice
select count(*) as removed_lines_still_present
  from invoice_lines l join invoices i on i.id = l.invoice_id
 where i.no = 'F-0001' and l.product_id in ('p19','p14','p16');

-- stock for the six products (invoice is unconfirmed, so factory lines post nothing yet)
select p.id, coalesce(s.qty, 0) as stock
  from products p
  left join v_product_stock s on s.product_id = p.id
 where p.id in ('p19','p14','p16','p06','p07','p08')
 order by p.id;

-- what the invoice would add to stock once he confirms receipt
select l.product_id, sum(coalesce(l.received_qty, l.qty)) as would_add
  from invoice_lines l join invoices i on i.id = l.invoice_id
 where i.no = 'F-0001'
 group by l.product_id
 having l.product_id in ('p04','p05','p06','p07','p08','p17')
 order by l.product_id;

-- price-list rows after the edit
select p.code, p.per_carton, round(v.pack_cost, 2) as packaging, round(v.unit_cost, 2) as cost,
       round(v.profit_piece, 2) as profit_piece, v.profit_pct, v.carton_price
  from v_product_cost v join products p on p.id = v.product_id
 where v.product_id in ('p04','p05','p08','p17')
 order by v.product_id;

rollback;
