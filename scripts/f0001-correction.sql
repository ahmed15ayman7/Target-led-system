-- Corrects the three lamp lines of F-0001 to the carton counts he confirmed, and the
-- 50W pack count in the product data. Dry run by default: wrap in BEGIN ... ROLLBACK to
-- see the result without writing. Apply only after he approves.
--
-- He confirmed: 20W 5 cartons x 50, 35W 8 cartons x 30, 50W 12 cartons x 20.
-- Everything else on the invoice is untouched.

\set ON_ERROR_STOP on

begin;

-- guard: refuse if the lines are not what we expect, so this can never double-apply
do $$
declare
  v_bad int;
begin
  select count(*) into v_bad
    from invoice_lines l join invoices i on i.id = l.invoice_id
   where i.no = 'F-0001'
     and ((l.product_id = 'p06' and not (l.cartons = 10 and l.qty = 200))
       or (l.product_id = 'p07' and not (l.cartons = 10 and l.qty = 200))
       or (l.product_id = 'p08' and not (l.cartons = 10 and l.qty = 120)));
  if v_bad > 0 then
    raise exception 'F-0001 lines are not in the expected state; nothing applied';
  end if;
end $$;

-- the three lines: cartons, pieces, and the line total follows qty x price.
-- received_qty is deliberately not touched: if a received quantity exists it stays.
update invoice_lines l
   set cartons = v.cartons,
       qty     = v.qty,
       total   = v.qty * l.price
  from (values ('p06', 5::numeric, 250::numeric),
               ('p07', 8::numeric, 240::numeric),
               ('p08', 12::numeric, 240::numeric)) as v(pid, cartons, qty)
 where l.product_id = v.pid
   and l.invoice_id = (select id from invoices where no = 'F-0001');

-- 50W carton holds 20 lamps, not 12. The other two are already right.
update products set per_carton = 20 where id = 'p08' and per_carton = 12;

-- what it adds up to now
select i.no,
       (select count(*) from invoice_lines where invoice_id = i.id) as lines,
       (select sum(total) from invoice_lines where invoice_id = i.id) as invoice_total,
       (select sum(pm.amount) from payments pm where pm.invoice_id = i.id) as paid,
       (select sum(total) from invoice_lines where invoice_id = i.id)
         - coalesce((select sum(pm.amount) from payments pm where pm.invoice_id = i.id), 0) as balance
  from invoices i where i.no = 'F-0001';

select product_id, cartons, qty, price, total, received_qty
  from invoice_lines
 where invoice_id = (select id from invoices where no = 'F-0001')
   and product_id in ('p06','p07','p08')
 order by product_id;

-- the 50W price-list effect of the new pack count
select p.code, p.per_carton, round(v.pack_cost, 2) as packaging, round(v.unit_cost, 2) as cost,
       v.profit_piece, v.profit_pct, v.carton_price
  from v_product_cost v join products p on p.id = v.product_id
 where v.product_id = 'p08';

rollback;
