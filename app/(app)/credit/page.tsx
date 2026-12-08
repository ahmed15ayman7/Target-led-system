import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { fmt0, money, todayCairo } from '@/lib/format';
import { loadParties } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function CreditPage() {
  const auth = await requireRole(['owner', 'accountant']);
  const db = auth.db;
  const today = todayCairo();

  const [customers, open] = await Promise.all([loadParties(db, 'customer'), loadOpenAll(db)]);
  const balances = new Map<string, number>();
  {
    const { data } = await db.from('v_party_balance').select('party_id,balance');
    for (const r of (data ?? []) as { party_id: string; balance: number }[]) {
      balances.set(r.party_id, Number(r.balance));
    }
  }

  const openByParty = new Map<string, { rest: number; oldest: string }>();
  for (const row of open) {
    const cur = openByParty.get(row.party_id) ?? { rest: 0, oldest: row.due };
    cur.rest += Number(row.rest);
    if (row.due && row.due < cur.oldest) cur.oldest = row.due;
    openByParty.set(row.party_id, cur);
  }

  const allowed = customers.filter((c) => c.credit_allowed);
  // Customers only: the factory and suppliers have balances too, and they are not
  // receivables.
  const totalCredit = customers.reduce((s, c) => {
    const b = balances.get(c.id) ?? 0;
    return s + (b > 0 ? b : 0);
  }, 0);
  const late = allowed.filter((c) => {
    const o = openByParty.get(c.id);
    return o ? o.oldest < today : false;
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h2>البيع الآجل</h2>
          <p>الحد والتأخير بيتقروا من الفواتير المفتوحة نفسها، مش من رقم متخزن.</p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="إجمالي الآجل" value={money(totalCredit)} tone="lead" />
        <Tile label="عملاء مسموح لهم" value={fmt0(allowed.length)} note={`من ${fmt0(customers.length)} عميل`} />
        <Tile label="متأخرين" value={fmt0(late.length)} tone={late.length ? 'bad' : undefined} note="عدّت مدة السماح" />
        <Tile label="فواتير مفتوحة" value={fmt0(open.length)} />
      </div>

      <Card title="العملاء">
        {customers.length === 0 ? (
          <Empty title="مفيش عملاء">ضيف عملاء من صفحة العملاء.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>العميل</th>
                  <th className="n">الحد</th>
                  <th className="n">الرصيد</th>
                  <th>الاستخدام</th>
                  <th>أقدم فاتورة</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => {
                  const balance = balances.get(c.id) ?? 0;
                  const limit = Number(c.credit_limit);
                  const used = limit > 0 ? Math.min(100, Math.round((balance / limit) * 100)) : 0;
                  const o = openByParty.get(c.id);
                  const isLate = o ? o.oldest < today : false;
                  return (
                    <tr key={c.id}>
                      <td data-label="العميل">
                        <Link href={`/customers/${c.id}`}>{c.name}</Link>
                        {c.area ? <div className="sub">{c.area}</div> : null}
                      </td>
                      <td data-label="الحد" className="n">{limit ? money(limit) : '—'}</td>
                      <td data-label="الرصيد" className="n">{money(balance)}</td>
                      <td data-label="الاستخدام" style={{ minWidth: 120 }}>
                        {limit ? (
                          <div className={'bar ' + (used >= 100 ? 'over' : used >= 80 ? 'hot' : '')} title={`${used}%`}>
                            <i style={{ width: used + '%' }} />
                          </div>
                        ) : (
                          <span className="sub">بدون حد</span>
                        )}
                      </td>
                      <td data-label="أقدم فاتورة" className="ltr">{o ? o.oldest.split('-').reverse().join('/') : '—'}</td>
                      <td data-label="الحالة">
                        {!c.credit_allowed ? (
                          <Pill tone="mute">آجل مقفول</Pill>
                        ) : isLate ? (
                          <Pill tone="bad">متأخر</Pill>
                        ) : balance > 0 ? (
                          <Pill tone="warn">عليه آجل</Pill>
                        ) : (
                          <Pill tone="ok">مسدد</Pill>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
