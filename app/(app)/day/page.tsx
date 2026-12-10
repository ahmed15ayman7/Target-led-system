import Link from 'next/link';
import { requireAuth } from '@/lib/auth';
import { addDays, dmy, fmt0, longDateAr, money, todayCairo } from '@/lib/format';
import { loadExpenses, loadPackaging, loadParties, loadPayments, loadProducts, loadVans } from '@/lib/data';
import { loadInvoicesWithLines } from '@/lib/data-extra';
import { dayTotals, invoiceTotal } from '@/lib/rules';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function DayPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const auth = await requireAuth();
  const db = auth.db;
  const { date: dateParam } = await searchParams;
  const today = todayCairo();
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;

  const [products, packaging, parties, vans, invoices, payments, expenses] = await Promise.all([
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadParties(db),
    loadVans(db, true),
    loadInvoicesWithLines(db, { from: date, to: date }),
    loadPayments(db, { from: date, to: date }),
    loadExpenses(db, { from: date, to: date }),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const packMap = new Map(packaging.map((p) => [p.id, p]));
  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const vanMap = new Map(vans.map((v) => [v.id, v]));
  const isCustomer = (id: string) => partyMap.get(id)?.type === 'customer';

  const sales = invoices.filter((i) => i.type === 'sale' && i.status !== 'cancelled');
  const purchases = invoices.filter((i) => i.type !== 'sale' && i.status !== 'cancelled');
  const customerPayments = payments.filter((p) => isCustomer(p.party_id));
  const supplierPayments = payments.filter((p) => !isCustomer(p.party_id));

  const totals = dayTotals({
    sales: sales.map((i) => ({ inv: i, lines: i.invoice_lines ?? [] })),
    customerPayments,
    supplierPayments,
    expenses,
    products: productMap,
    packaging: packMap,
  });

  const soldMap = new Map<string, { name: string; cartons: number; qty: number; value: number }>();
  for (const inv of sales) {
    for (const l of inv.invoice_lines ?? []) {
      const key = l.product_id ?? l.name;
      const cur = soldMap.get(key) ?? { name: l.name, cartons: 0, qty: 0, value: 0 };
      cur.cartons += Number(l.cartons || 0);
      cur.qty += Number(l.qty || 0);
      cur.value += Number(l.total || 0);
      soldMap.set(key, cur);
    }
  }
  const sold = [...soldMap.values()].sort((a, b) => b.value - a.value);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>اليومية</h2>
          <p>{longDateAr(date)} · كل اللي حصل في اليوم ده</p>
        </div>
        <div className="actions datenav">
          <Link className="btn sm" href={`/day?date=${addDays(date, -1)}`}>اليوم اللي فات</Link>
          <form action="/day" method="get">
            <input lang="en-GB" type="date" name="date" defaultValue={date} />
            <button className="btn sm" type="submit">اعرض</button>
          </form>
          <Link className="btn sm" href={`/day?date=${addDays(date, 1)}`}>اليوم اللي بعده</Link>
          {date !== today ? <Link className="btn sm ghost" href="/day">النهارده</Link> : null}
        </div>
      </div>

      <div className="tiles">
        <Tile label="مبيعات كاش" value={money(totals.cashSales)} tone="lead" />
        <Tile label="مبيعات آجل" value={money(totals.creditSales)} />
        <Tile label="التحصيل" value={money(totals.collected)} tone="good" />
        <Tile label="دفعنا للموردين" value={money(totals.paidOut)} />
        <Tile label="المصاريف" value={money(totals.expenses)} tone={totals.expenses ? 'bad' : undefined} />
        <Tile label="صافي النقدية" value={money(totals.netCash)} note="التحصيل − المصاريف" />
        <Tile
          label="ربح تقريبي"
          value={totals.costUnknown ? 'غير معروف' : money(totals.gross)}
          note={totals.costUnknown ? 'فيه صنف من غير سعر تغليف' : 'المبيعات − التكلفة'}
          tone={totals.costUnknown ? 'bad' : 'good'}
        />
      </div>

      <div className="grid g2">
        <Card title="فواتير اليوم" actions={<span className="sub">{fmt0(sales.length)} فاتورة</span>}>
          {sales.length === 0 ? (
            <Empty title="مفيش فواتير في اليوم ده">جرّب يوم تاني أو اعمل فاتورة بيع.</Empty>
          ) : (
            <div className="tbl-wrap cards">
              <table>
                <thead>
                  <tr>
                    <th>رقم</th>
                    <th>العميل</th>
                    <th>من</th>
                    <th>الدفع</th>
                    <th className="n">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((inv) => (
                    <tr key={inv.id}>
                      <td data-label="رقم" className="code">
                        <Link href={`/sales/${inv.id}`}>{inv.no}</Link>
                      </td>
                      <td data-label="العميل">{partyMap.get(inv.party_id)?.name ?? '—'}</td>
                      <td data-label="من">{inv.van_id ? vanMap.get(inv.van_id)?.name ?? 'عربية' : 'المخزن'}</td>
                      <td data-label="الدفع">{inv.pay_type === 'credit' ? <Pill tone="acc">آجل</Pill> : <Pill tone="mute">كاش</Pill>}</td>
                      <td data-label="الإجمالي" className="n">{money(invoiceTotal(inv, inv.invoice_lines ?? []))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td data-label="رقم" colSpan={4}>الإجمالي</td>
                    <td data-label="العميل" className="n">{money(totals.sales)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>

        <Card title="الأصناف اللي اتباعت">
          {sold.length === 0 ? (
            <Empty title="مفيش مبيعات">مفيش أصناف اتباعت في اليوم ده.</Empty>
          ) : (
            <div className="tbl-wrap cards">
              <table>
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th className="n">كراتين</th>
                    <th className="n">قطع</th>
                    <th className="n">القيمة</th>
                  </tr>
                </thead>
                <tbody>
                  {sold.map((s) => (
                    <tr key={s.name}>
                      <td data-label="الصنف">{s.name}</td>
                      <td data-label="كراتين" className="n">{fmt0(s.cartons)}</td>
                      <td data-label="قطع" className="n">{fmt0(s.qty)}</td>
                      <td data-label="القيمة" className="n">{money(s.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="التحصيل والمدفوعات">
          {payments.length === 0 ? (
            <Empty title="مفيش حركة فلوس">التحصيل من العملاء ومدفوعات الموردين بتظهر هنا.</Empty>
          ) : (
            <div className="list">
              {payments.map((p) => (
                <div className="row" key={p.id}>
                  <div className="grow">
                    <b>{partyMap.get(p.party_id)?.name ?? '—'}</b>
                    <div className="sub">
                      {p.method}
                      {p.van_id ? ' · ' + (vanMap.get(p.van_id)?.name ?? 'عربية') : ''}
                      {isCustomer(p.party_id) ? '' : ' · دفعة مورد'}
                    </div>
                  </div>
                  <Pill tone={isCustomer(p.party_id) ? 'ok' : 'mute'}>{money(p.amount)}</Pill>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="المصاريف">
          {expenses.length === 0 ? (
            <Empty title="مفيش مصاريف">أي مصروف بيتسجل هنا وبينزل من صافي النقدية.</Empty>
          ) : (
            <div className="list">
              {expenses.map((e) => (
                <div className="row" key={e.id}>
                  <div className="grow">
                    <b>{e.category}</b>
                    <div className="sub">
                      {e.note ?? ''}
                      {e.van_id ? ' · ' + (vanMap.get(e.van_id)?.name ?? 'عربية') : ''}
                    </div>
                  </div>
                  <Pill tone="bad">{money(e.amount)}</Pill>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="حركة البضاعة">
          {purchases.length === 0 ? (
            <Empty title="مفيش حركة بضاعة">استلام من المصنع أو تحميل عربية بيتسجل هنا.</Empty>
          ) : (
            <div className="list">
              {purchases.map((inv) => (
                <div className="row" key={inv.id}>
                  <div className="grow">
                    <b>{inv.type === 'factory' ? 'فاتورة مصنع' : 'فاتورة تغليف'} {inv.no}</b>
                    <div className="sub">
                      {partyMap.get(inv.party_id)?.name ?? '—'} ·{' '}
                      {(inv.invoice_lines ?? []).length} سطر
                      {inv.type === 'factory' && inv.received_confirmed === false ? ' · استلام غير مؤكد' : ''}
                    </div>
                  </div>
                  <Pill tone={inv.received_confirmed === false ? 'warn' : 'info'}>
                    {money(invoiceTotal(inv, inv.invoice_lines ?? []))}
                  </Pill>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="sub" style={{ marginTop: 16 }}>
        التاريخ {dmy(date)} — التواريخ بتوقيت القاهرة.
      </p>
    </>
  );
}
