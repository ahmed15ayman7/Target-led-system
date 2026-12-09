-- 0017_payment_reference.sql
-- How the money moved is already on payments.method (كاش / شيك / …). A cheque also
-- needs its number, and a transfer its reference, so the invoice can print it and
-- the office can match the paper to the row. Nullable: most payments have none.
alter table public.payments add column if not exists reference text;
