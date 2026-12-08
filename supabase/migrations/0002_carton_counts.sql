-- 0002_carton_counts.sql
-- Pieces per carton for the 20 W and 35 W lamps, corrected by the owner
-- (Ahmed, 2026-12-08): 20 W = 50 per carton, 35 W = 30 per carton.
--
-- These are the pieces-per-carton the box print carries, not the numbers the
-- factory invoice F-0001 happens to imply: F-0001 records 10 cartons and 200
-- pieces for each of the two lines, which is 20 per carton. That conflict is
-- still open with the owner and this migration does not touch F-0001: the
-- invoice lines stay exactly as the document records them.
--
-- Consequence to keep in mind while the conflict is open: v_packaging_stock
-- charges cartons from the invoice's own `cartons` column when it is present
-- (it is, 10 for both lines), so packaging stock is unaffected. Unit cost for
-- these two products does change, because the carton price is now spread over
-- 50 / 30 pieces instead of 20.

update public.products set per_carton = 50 where id = 'p06';  -- لمبة 20 وات أبيض
update public.products set per_carton = 30 where id = 'p07';  -- لمبة 35 وات أبيض
