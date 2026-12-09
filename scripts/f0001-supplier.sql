-- F-0001 becomes a supplier document: the real factory, its Tanta address, the two
-- transfer numbers, and the company's legal name as the receiver.
-- Touches no invoice, no line, no payment, no total.
\set ON_ERROR_STOP on
begin;

update parties
   set name    = 'مصنع م/ عامر',
       area    = 'طنطا',
       address = 'طنطا',
       phone   = '01120440042',
       phone2  = '01010562727'
 where id = '00000000-0000-4000-8000-000000000001';

delete from party_payment_methods where party_id = '00000000-0000-4000-8000-000000000001';
insert into party_payment_methods (party_id, method, number, sort_order) values
  ('00000000-0000-4000-8000-000000000001', 'instapay',      '01120440042', 10),
  ('00000000-0000-4000-8000-000000000001', 'vodafone_cash', '01010562727', 20);

update settings
   set value = value || '{"legal_name":"شركة تارجت للتوزيع"}'::jsonb
 where key = 'company';

select id, name, area, address, phone, phone2 from parties where id = '00000000-0000-4000-8000-000000000001';
select method, number from party_payment_methods where party_id = '00000000-0000-4000-8000-000000000001' order by sort_order;
select value from settings where key = 'company';

commit;
