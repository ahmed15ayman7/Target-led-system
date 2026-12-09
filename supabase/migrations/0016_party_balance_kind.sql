-- 0016: say which way the money goes. The same balance number is a receivable from a
-- customer and a payable to a factory or supplier; until now only the screens knew that.

create or replace view v_party_balance as
  select pt.id as party_id,
         pt.opening_balance
           + coalesce((select sum(t.total) from invoices i join v_invoice_totals t on t.invoice_id = i.id
                        where i.party_id = pt.id and i.status <> 'cancelled'), 0)
           - coalesce((select sum(p.amount) from payments p where p.party_id = pt.id), 0) as balance,
         greatest((select max(i.date) from invoices i where i.party_id = pt.id and i.status <> 'cancelled'),
                  (select max(p.date) from payments p where p.party_id = pt.id)) as last_deal,
         case when pt.type = 'customer' then 'receivable' else 'payable' end as balance_kind
    from parties pt;
