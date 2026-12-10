import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { addDays, dmy, fmt0, longDateAr, money, r2, todayCairo, weekdayAr } from '@/lib/format';
import { loadExpenses, loadPackaging, loadProducts } from '@/lib/data';
import { loadInvoicesWithLines } from '@/lib/data-extra';
import { invoiceTotal, unitCostParts } from '@/lib/rules';
import DailyChart, { type DayPoint } from '@/components/DailyChart';
import ProfitChart from '@/components/ProfitChart';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

/** الشارتس: مبيعات كل يوم بخط أخضر ومصاريفه بخط أحمر على نفس الرسم، وتحتها
 *  قايمة الأيام عشان أي قمة تتفتح على اليوم اللي عملها.
 *
 *  المبيعات من فواتير البيع (بدون الملغى)، والمصاريف من سطور المصاريف غير الملغاة،
 *  والربح = المبيعات − تكلفة البضاعة المباعة (نفس حساب اليومية). مفيش رقم جديد
 *  بيتحسب هنا: كل حاجة من صفوف موجودة. */
export default async function ChartsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const auth = await requireRole(['owner', 'accountant']);
  const db = auth.db;
  const sp = await searchParams;
  const today = todayCairo();
  const monthStart = today.slice(0, 7) + '-01';
  let from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : monthStart;
  let to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];

  const [invoices, expenses, products, packaging] = await Promise.all([
    loadInvoicesWithLines(db, { type: 'sale', from, to }),
    loadExpenses(db, { from, to }),
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const packMap = new Map(packaging.map((p) => [p.id, p]));

  type Acc = { sales: number; cost: number; expenses: number; invoices: number; costUnknown: boolean };
  const byDate = new Map<string, Acc>();
  const acc = (date: string): Acc => {
    let a = byDate.get(date);
    if (!a) {
      a = { sales: 0, cost: 0, expenses: 0, invoices: 0, costUnknown: false };
      byDate.set(date, a);
    }
    return a;
  };

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;
    const a = acc(inv.date);
    a.sales += invoiceTotal(inv, inv.invoice_lines ?? []);
    a.invoices += 1;
    for (const l of inv.invoice_lines ?? []) {
      if (!l.product_id) continue;
      if (l.cost != null) {
        a.cost += Number(l.qty) * Number(l.cost);
      } else {
        const parts = unitCostParts(productMap.get(l.product_id), packMap);
        if (!parts.known) a.costUnknown = true;
        a.cost += Number(l.qty) * (parts.unit ?? Number(productMap.get(l.product_id)?.factory_price || 0));
      }
    }
  }
  for (const e of expenses) {
    acc(e.date).expenses += Number(e.amount || 0);
  }

  // every day of the range, so a day with nothing on it reads as a dip to zero
  const days: DayPoint[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const a = byDate.get(d);
    days.push({
      date: d,
      sales: r2(a?.sales ?? 0),
      expenses: r2(a?.expenses ?? 0),
      profit: r2((a?.sales ?? 0) - (a?.cost ?? 0)),
      invoices: a?.invoices ?? 0,
    });
  }

  const active = days.filter((d) => d.sales > 0 || d.expenses > 0 || d.invoices > 0);
  const totalSales = r2(days.reduce((s, d) => s + d.sales, 0));
  const totalExpenses = r2(days.reduce((s, d) => s + d.expenses, 0));
  const totalProfit = r2(days.reduce((s, d) => s + d.profit, 0));
  // الربح فوق تكلفة البضاعة بس. الصافي هو اللي بعد المصاريف، والرقمين لازم
  // يظهروا جنب بعض عشان محدش يقرا الإجمالي كأنه صافي.
  const totalNet = r2(totalProfit - totalExpenses);
  const totalInvoices = days.reduce((s, d) => s + d.invoices, 0);
  const best = days.reduce<DayPoint | null>((m, d) => (!m || d.sales > m.sales ? d : m), null);
  const costUnknown = [...byDate.values()].some((a) => a.costUnknown);

  const ranges = [
    { label: 'آخر 7 أيام', from: addDays(today, -6), to: today },
    { label: 'الشهر ده', from: monthStart, to: today },
    { label: 'الشهر اللي فات', from: addDays(monthStart, -1).slice(0, 7) + '-01', to: addDays(monthStart, -1) },
    { label: 'آخر 30 يوم', from: addDays(today, -29), to: today },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h2>الشارتس</h2>
          <p>مبيعات كل يوم بالخط الأخضر ومصاريفه بالخط الأحمر، من {dmy(from)} لـ{dmy(to)}.</p>
        </div>
        <div className="actions">
          {ranges.map((r) => (
            <Link
              key={r.label}
              className={'btn sm' + (r.from === from && r.to === to ? ' primary' : '')}
              href={`/charts?from=${r.from}&to=${r.to}`}
            >
              {r.label}
            </Link>
          ))}
        </div>
      </div>

      <form className="filters" action="/charts" method="get">
        <div className="field">
          <label htmlFor="c-from">من</label>
          <input id="c-from" lang="en-GB" type="date" name="from" defaultValue={from} />
        </div>
        <div className="field">
          <label htmlFor="c-to">إلى</label>
          <input id="c-to" lang="en-GB" type="date" name="to" defaultValue={to} />
        </div>
        <button className="btn" type="submit">اعرض</button>
      </form>

      <div className="tiles">
        <Tile label="إجمالي المبيعات" value={money(totalSales)} note={`${fmt0(totalInvoices)} فاتورة`} tone="lead" />
        <Tile label="إجمالي المصاريف" value={money(totalExpenses)} note="مصاريف مسجلة، بدون الملغى" />
        <Tile
          label="الربح الإجمالي"
          value={money(totalProfit)}
          note="المبيعات − تكلفة البضاعة، قبل المصاريف"
          tone={totalProfit >= 0 ? 'good' : 'bad'}
        />
        <Tile
          label="الصافي بعد المصاريف"
          value={money(totalNet)}
          note="الربح الإجمالي − المصاريف"
          tone={totalNet >= 0 ? 'good' : 'bad'}
        />
        <Tile
          label="أعلى يوم مبيعًا"
          value={best && best.sales > 0 ? money(best.sales) : '—'}
          note={best && best.sales > 0 ? `${weekdayAr(best.date)} ${dmy(best.date)}` : 'مفيش مبيعات في الفترة'}
        />
      </div>

      <Card
        className="chart-card"
        title={`حركة الفترة · ${longDateAr(from)} — ${longDateAr(to)}`}
        actions={
          <div className="chart-legend">
            <span><i style={{ background: '#35D399', color: '#35D399' }} /> مبيعات</span>
            <span><i style={{ background: '#FF6B6B', color: '#FF6B6B' }} /> مصاريف</span>
          </div>
        }
      >
        <DailyChart days={days} />
        <div className="chart-foot">
          <span>
            المبيعات من فواتير البيع، والمصاريف من سطور المصاريف. المس كل يوم على الرسم تشوف أرقامه. «ربح إجمالي» يعني
            المبيعات − تكلفة البضاعة قبل المصاريف، و«صافي» يعني بعد ما تتخصم مصاريف اليوم.
          </span>
          {costUnknown ? <Pill tone="warn">فيه يوم تكلفته غير معروفة</Pill> : null}
        </div>
      </Card>

      <Card
        className="chart-card"
        title="الأرباح · تراكمي من أول الفترة"
        actions={
          <div className="chart-legend">
            <span><i style={{ background: '#F3C77B', color: '#F3C77B' }} /> ربح إجمالي</span>
            <span><i className="dash" style={{ background: '#9FB8E6', color: '#9FB8E6' }} /> صافي بعد المصاريف</span>
          </div>
        }
      >
        <div className="chart-sum">
          <div>
            <span>إجمالي الفترة</span>
            <b style={{ color: '#F3C77B' }}>{money(totalProfit)}</b>
          </div>
          <div>
            <span>الصافي بعد المصاريف</span>
            <b style={{ color: '#9FB8E6' }}>{money(totalNet)}</b>
          </div>
          <div>
            <span>المصاريف المخصومة</span>
            <b>{money(totalExpenses)}</b>
          </div>
        </div>
        <ProfitChart days={days} />
        <div className="chart-foot">
          <span>
            الخط الذهبي ربح إجمالي (المبيعات − تكلفة البضاعة)، والخط الفاتح المتقطع هو الصافي بعد خصم المصاريف، والاتنين
            تراكمي من أول الفترة. المس أي يوم تشوف ربحه وصافيه وتراكمي الاتنين.
          </span>
        </div>
      </Card>

      <Card title="تفاصيل الأيام">
        {active.length === 0 ? (
          <Empty title="مفيش حركة في الفترة دي">جرّب مدى تاني، أو سجّل فاتورة أو مصروف.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>اليوم</th>
                  <th className="n">مبيعات</th>
                  <th className="n">مصاريف</th>
                  <th className="n">ربح إجمالي</th>
                  <th className="n">صافي بعد المصاريف</th>
                  <th className="n">فواتير</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...active].reverse().map((d) => (
                  <tr key={d.date}>
                    <td data-label="اليوم">
                      {dmy(d.date)} <span className="sub">{weekdayAr(d.date)}</span>
                    </td>
                    <td data-label="مبيعات" className="n">{d.sales ? money(d.sales) : '—'}</td>
                    <td data-label="مصاريف" className="n">{d.expenses ? money(d.expenses) : '—'}</td>
                    <td data-label="ربح إجمالي" className="n">{d.sales || d.invoices ? money(d.profit) : '—'}</td>
                    <td data-label="صافي بعد المصاريف" className="n">
                      {d.sales || d.invoices || d.expenses ? money(r2(d.profit - d.expenses)) : '—'}
                    </td>
                    <td data-label="فواتير" className="n">{d.invoices || '—'}</td>
                    <td>
                      <Link className="btn sm" href={`/day?date=${d.date}`}>
                        افتح اليوم
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="اليوم">إجمالي الفترة</td>
                  <td data-label="مبيعات" className="n">{money(totalSales)}</td>
                  <td data-label="مصاريف" className="n">{money(totalExpenses)}</td>
                  <td data-label="ربح إجمالي" className="n">{money(totalProfit)}</td>
                  <td data-label="صافي بعد المصاريف" className="n">{money(totalNet)}</td>
                  <td data-label="فواتير" className="n">{fmt0(totalInvoices)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
