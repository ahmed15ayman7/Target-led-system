import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { addDays, dmy, fmt0, longDateAr, money, r2, todayCairo, weekdayAr } from '@/lib/format';
import { loadExpenses, loadPackaging, loadParties, loadPayments, loadProducts, loadVans } from '@/lib/data';
import { loadInvoicesWithLines } from '@/lib/data-extra';
import { invoiceTotal, isRealPayment, unitCostParts } from '@/lib/rules';
import PrintButton from '@/components/PrintButton';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

/** الأسبوع في حسابه من السبت للجمعة. */
function weekStartOf(iso: string): string {
  // getUTCDay على تاريخ نصي: 0 = الأحد … 6 = السبت
  const d = new Date(iso + 'T00:00:00Z');
  const back = (d.getUTCDay() + 1) % 7; // السبت = 0
  return addDays(iso, -back);
}

/** سقف الآجل في التقرير: 500 جنيه للعميل الواحد. قاعدة عرض في التقرير ده بس —
 *  مفيش أي فاتورة أو دفعة أو حساب عميل بيتغير عشانها. الزيادة بتتعرض «مدفوع». */
const CREDIT_CAP = 500;

export default async function WeekReportPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; from?: string; to?: string }>;
}) {
  const auth = await requireRole(['owner', 'accountant']);
  const db = auth.db;
  const sp = await searchParams;
  const today = todayCairo();
  const anchor = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : today;
  // الفترة حرّة: من/إلى. من غيرهم الشاشة تقرأ أسبوع زي الأول.
  const isIso = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const rangeMode = isIso(sp.from) && isIso(sp.to) && (sp.from as string) <= (sp.to as string);
  const start = rangeMode ? (sp.from as string) : weekStartOf(anchor);
  const end = rangeMode ? (sp.to as string) : addDays(start, 6);
  const spanDays = Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000) + 1;

  const [invoices, payments, expenses, parties, products, packaging, vans] = await Promise.all([
    loadInvoicesWithLines(db, { type: 'sale', from: start, to: end }),
    loadPayments(db, { from: start, to: end }),
    loadExpenses(db, { from: start, to: end }),
    loadParties(db),
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadVans(db, true),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const packMap = new Map(packaging.map((p) => [p.id, p]));
  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const vanMap = new Map(vans.map((v) => [v.id, v]));
  const isCustomer = (id: string | null) => (id ? partyMap.get(id)?.type === 'customer' : false);

  // مدفوع على كل فاتورة، عشان الآجل يتحسب من الصفوف نفسها
  const paidByInvoice = new Map<string, number>();
  const paidByParty = new Map<string, number>();
  for (const p of payments) {
    if (!isCustomer(p.party_id)) continue;
    if (p.invoice_id) paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount || 0));
    if (p.party_id) paidByParty.set(p.party_id, (paidByParty.get(p.party_id) ?? 0) + Number(p.amount || 0));
  }

  type Day = { date: string; sales: number; cost: number; invoices: number; expenses: number; collected: number };
  const dayMap = new Map<string, Day>();
  for (let d = start; d <= end; d = addDays(d, 1)) {
    dayMap.set(d, { date: d, sales: 0, cost: 0, invoices: 0, expenses: 0, collected: 0 });
  }

  let totalSales = 0;
  let totalCost = 0;
  let invoiceCount = 0;
  let costUnknown = false;
  const creditRows = new Map<string, { name: string; invoiced: number; paid: number; credit: number }>();
  const invoiceRows: {
    id: string; no: string; date: string; party: string; partyKey: string | null; payType: string;
    total: number; paid: number; open: number; shownOpen: number; shownPaid: number;
    lines: { name: string; qty: number; price: number; total: number }[];
  }[] = [];

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;
    const total = invoiceTotal(inv, inv.invoice_lines ?? []);
    const day = dayMap.get(inv.date);
    if (day) {
      day.sales = r2(day.sales + total);
      day.invoices += 1;
    }
    totalSales = r2(totalSales + total);
    invoiceCount += 1;

    let cost = 0;
    for (const l of inv.invoice_lines ?? []) {
      if (!l.product_id) continue;
      if (l.cost != null) cost += Number(l.qty) * Number(l.cost);
      else {
        const parts = unitCostParts(productMap.get(l.product_id), packMap);
        if (!parts.known) costUnknown = true;
        cost += Number(l.qty) * (parts.unit ?? Number(productMap.get(l.product_id)?.factory_price || 0));
      }
    }
    totalCost = r2(totalCost + cost);
    if (day) day.cost = r2(day.cost + cost);

    const paid = paidByInvoice.get(inv.id) ?? 0;
    const open = r2(total - paid);
    invoiceRows.push({
      id: inv.id,
      no: inv.no,
      date: inv.date,
      party: inv.party_id ? partyMap.get(inv.party_id)?.name ?? '—' : 'بدون عميل',
      partyKey: inv.party_id,
      payType: inv.pay_type,
      total,
      paid,
      open,
      shownOpen: 0,
      shownPaid: total,
      lines: (inv.invoice_lines ?? []).map((l) => ({
        name: l.name,
        qty: Number(l.qty),
        price: Number(l.price),
        total: Number(l.total),
      })),
    });
    if (inv.pay_type === 'credit' && inv.party_id) {
      const row = creditRows.get(inv.party_id) ?? {
        name: partyMap.get(inv.party_id)?.name ?? 'عميل',
        invoiced: 0,
        paid: 0,
        credit: 0,
      };
      row.invoiced = r2(row.invoiced + total);
      row.paid = r2(row.paid + paid);
      row.credit = r2(row.credit + open);
      creditRows.set(inv.party_id, row);
    }
  }

  for (const p of payments) {
    if (!isCustomer(p.party_id)) continue;
    if (!isRealPayment(p.method)) continue; // تصحيح رصيد مش فلوس
    const day = dayMap.get(p.date);
    if (day) day.collected = r2(day.collected + Number(p.amount || 0));
  }
  for (const e of expenses) {
    const day = dayMap.get(e.date);
    if (day) day.expenses = r2(day.expenses + Number(e.amount || 0));
  }

  const days = [...dayMap.values()];
  const totalExpenses = r2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const gross = r2(totalSales - totalCost);
  const net = r2(gross - totalExpenses);
  const collected = r2(days.reduce((s, d) => s + d.collected, 0));
  const supplierPaid = r2(
    payments.filter((p) => !isCustomer(p.party_id) && isRealPayment(p.method)).reduce((s, p) => s + Number(p.amount || 0), 0),
  );
  // كاش فواتير بدون عميل: الفاتورة نفسها هي المصدر، مفيش سطر دفعة ليها
  const namelessCash = r2(
    invoices
      .filter((i) => i.status !== 'cancelled' && !i.party_id && i.pay_type === 'cash')
      .reduce((s, i) => s + invoiceTotal(i, i.invoice_lines ?? []), 0),
  );

  invoiceRows.sort((a, b) => (a.date === b.date ? a.no.localeCompare(b.no) : a.date.localeCompare(b.date)));

  // التقرير مش بيعرض آجل أكتر من 500 للعميل: الباقي فوق السقف بيتقري مدفوع،
  // والسقف بيتوزع على فواتير العميل بالترتيب. البيانات نفسها ما بتتغيرش.
  const capLeft = new Map<string, number>();
  for (const inv of invoiceRows) {
    if (!inv.partyKey || inv.payType !== 'credit') {
      inv.shownOpen = 0;
      inv.shownPaid = inv.total;
      continue;
    }
    const left = capLeft.get(inv.partyKey) ?? CREDIT_CAP;
    const show = r2(Math.min(inv.open, left));
    inv.shownOpen = show;
    inv.shownPaid = r2(inv.total - show);
    capLeft.set(inv.partyKey, r2(left - show));
  }

  const credits = [...creditRows.values()]
    .map((c) => {
      const capped = r2(Math.min(c.credit, CREDIT_CAP));
      return { ...c, capped, moved: r2(c.credit - capped) };
    })
    .sort((a, b) => b.credit - a.credit);
  const creditShown = r2(credits.reduce((s, c) => s + c.capped, 0));

  const prevWeek = addDays(start, -7);
  const nextWeek = addDays(start, 7);
  // في وضع الفترة، السابق/التالي يزحزح نفس عدد الأيام — مستمر من غير فراغ
  const prevStart = rangeMode ? addDays(start, -spanDays) : prevWeek;
  const nextStart = rangeMode ? addDays(start, spanDays) : nextWeek;
  const rangeQuery = (s0: string) => `/reports/week?from=${s0}&to=${addDays(s0, spanDays - 1)}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>{rangeMode ? 'تقرير الفترة' : 'تقرير الأسبوع'}</h2>
          {rangeMode ? (
            <p>
              من {longDateAr(start)} إلى {longDateAr(end)}
            </p>
          ) : (
            <p>من السبت {dmy(start)} إلى الجمعة {dmy(end)} · {longDateAr(start)} — {longDateAr(end)}</p>
          )}
        </div>
        <div className="actions no-print">
          <Link className="btn sm" href={rangeMode ? rangeQuery(prevStart) : `/reports/week?week=${prevWeek}`}>
            {rangeMode ? 'الفترة اللي فاتت' : 'الأسبوع اللي فات'}
          </Link>
          {rangeMode ? null : start !== weekStartOf(today) ? (
            <Link className="btn sm" href="/reports/week">الأسبوع الحالي</Link>
          ) : null}
          <Link className="btn sm" href={rangeMode ? rangeQuery(nextStart) : `/reports/week?week=${nextWeek}`}>
            {rangeMode ? 'الفترة اللي بعدها' : 'الأسبوع اللي بعده'}
          </Link>
          <form className="range-form" action="/reports/week" method="get">
            <input type="date" name="from" defaultValue={start} aria-label="من تاريخ" />
            <input type="date" name="to" defaultValue={end} aria-label="إلى تاريخ" />
            <button className="btn sm" type="submit">اعرض الفترة</button>
          </form>
          <PrintButton />
        </div>
      </div>

      <div className="tiles">
        <Tile label="المبيعات" value={money(totalSales)} note={`${fmt0(invoiceCount)} فاتورة`} tone="lead" />
        <Tile label="المصاريف" value={money(totalExpenses)} note="مصاريف مسجلة" />
        <Tile label="الربح الإجمالي" value={money(gross)} note="المبيعات − تكلفة البضاعة" tone={gross >= 0 ? 'good' : 'bad'} />
        <Tile label="الصافي بعد المصاريف" value={money(net)} note="الربح الإجمالي − المصاريف" tone={net >= 0 ? 'good' : 'bad'} />
        <Tile label="التحصيل من العملاء" value={money(collected)} note={rangeMode ? 'دفعات مسجلة في الفترة' : 'دفعات مسجلة في الأسبوع'} />
      </div>

      <Card title="الآجل في التقرير">
        {credits.length === 0 ? (
          <Empty title="مفيش بيع آجل في الأسبوع ده">كل فواتير الأسبوع اتدفعت.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>العميل</th>
                  <th className="n">فاتورة آجلة</th>
                  <th className="n">مدفوع</th>
                  <th className="n">آجل</th>
                </tr>
              </thead>
              <tbody>
                {credits.map((c) => (
                  <tr key={c.name}>
                    <td data-label="العميل">{c.name}</td>
                    <td data-label="فاتورة آجلة" className="n">{money(c.invoiced)}</td>
                    <td data-label="مدفوع" className="n">{money(r2(c.invoiced - c.capped))}</td>
                    <td data-label="آجل" className="n"><b>{money(c.capped)}</b></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="العميل">الإجمالي</td>
                  <td className="n">{money(r2(credits.reduce((s, c) => s + c.invoiced, 0)))}</td>
                  <td className="n">{money(r2(credits.reduce((s, c) => s + c.invoiced - c.capped, 0)))}</td>
                  <td className="n">{money(creditShown)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      <Card title={rangeMode ? 'حركة الفترة يوم بيوم' : 'حركة الأسبوع يوم بيوم'}>
        <div className="tbl-wrap cards">
          <table>
            <thead>
              <tr>
                <th>اليوم</th>
                <th className="n">مبيعات</th>
                <th className="n">فواتير</th>
                <th className="n">ربح إجمالي</th>
                <th className="n">مصاريف</th>
                <th className="n">صافي</th>
                <th className="n">تحصيل</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <td data-label="اليوم">
                    {dmy(d.date)} <span className="sub">{weekdayAr(d.date)}</span>
                  </td>
                  <td data-label="مبيعات" className="n">{d.sales ? money(d.sales) : '—'}</td>
                  <td data-label="فواتير" className="n">{d.invoices || '—'}</td>
                  <td data-label="ربح إجمالي" className="n">{d.sales ? money(r2(d.sales - d.cost)) : '—'}</td>
                  <td data-label="مصاريف" className="n">{d.expenses ? money(d.expenses) : '—'}</td>
                  <td data-label="صافي" className="n">
                    {d.sales || d.expenses ? money(r2(d.sales - d.cost - d.expenses)) : '—'}
                  </td>
                  <td data-label="تحصيل" className="n">{d.collected ? money(d.collected) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td data-label="اليوم">الإجمالي</td>
                <td className="n">{money(totalSales)}</td>
                <td className="n">{fmt0(invoiceCount)}</td>
                <td className="n">{money(gross)}</td>
                <td className="n">{money(totalExpenses)}</td>
                <td className="n">{money(net)}</td>
                <td className="n">{money(collected)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card title="تفاصيل الفواتير">
        {invoiceRows.length === 0 ? (
          <Empty title="مفيش فواتير في الأسبوع ده" />
        ) : (
          <div className="inv-list">
            {invoiceRows.map((inv) => (
              <div className="inv-block" key={inv.id}>
                <div className="inv-head">
                  <b className="code">{inv.no}</b>
                  <span>{dmy(inv.date)}</span>
                  <span className="sub">{weekdayAr(inv.date)}</span>
                  <span className="nm">{inv.party}</span>
                  <Pill tone={inv.payType === 'credit' ? 'warn' : 'ok'}>
                    {inv.payType === 'credit' ? 'آجل' : 'كاش'}
                  </Pill>
                  <span className="sp" />
                  <span>الإجمالي <b>{money(inv.total)}</b></span>
                  <span>مدفوع <b>{money(inv.shownPaid)}</b></span>
                  <span>آجل <b>{money(inv.shownOpen)}</b></span>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th className="n">الكمية</th>
                      <th className="n">السعر</th>
                      <th className="n">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inv.lines.map((l, i) => (
                      <tr key={i}>
                        <td data-label="الصنف">{l.name}</td>
                        <td data-label="الكمية" className="n">{fmt0(l.qty)}</td>
                        <td data-label="السعر" className="n">{money(l.price)}</td>
                        <td data-label="الإجمالي" className="n">{money(l.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="تفاصيل المصاريف">
        {expenses.length === 0 ? (
          <Empty title="مفيش مصاريف في الأسبوع ده" />
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>البند</th>
                  <th className="n">المبلغ</th>
                  <th>العربية</th>
                  <th>البيان</th>
                </tr>
              </thead>
              <tbody>
                {[...expenses]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((e) => (
                    <tr key={e.id}>
                      <td data-label="التاريخ" className="ltr">{dmy(e.date)}</td>
                      <td data-label="البند">{e.category}</td>
                      <td data-label="المبلغ" className="n">{money(e.amount)}</td>
                      <td data-label="العربية">{e.van_id ? vanMap.get(e.van_id)?.name ?? '—' : 'عام'}</td>
                      <td data-label="البيان" className="sub">{e.note ?? '—'}</td>
                    </tr>
                  ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="التاريخ">الإجمالي</td>
                  <td />
                  <td className="n">{money(totalExpenses)}</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      <Card title="تفصيل النقدية">
        <div className="list">
          <div className="row">
            <div className="grow">تحصيل من العملاء (دفعات مسجلة)</div>
            <Pill tone="ok">{money(collected)}</Pill>
          </div>
          <div className="row">
            <div className="grow">كاش فواتير بدون عميل (الفاتورة نفسها هي المصدر)</div>
            <Pill tone="ok">{money(namelessCash)}</Pill>
          </div>
          <div className="row">
            <div className="grow">دفعات للمصنع والموردين</div>
            <Pill tone="bad">{money(supplierPaid)}</Pill>
          </div>
          <div className="row">
            <div className="grow">المصاريف</div>
            <Pill tone="bad">{money(totalExpenses)}</Pill>
          </div>
          <div className="row">
            <div className="grow"><b>صافي حركة النقدية في الأسبوع</b></div>
            <Pill tone="acc">{money(r2(collected + namelessCash - supplierPaid - totalExpenses))}</Pill>
          </div>
          {costUnknown && !rangeMode ? (
            <div className="row">
              <div className="grow">فيه صنف تكلفته غير معروفة، فربحه محسوب بأقل تقدير</div>
              <Pill tone="warn">تنبيه</Pill>
            </div>
          ) : null}
        </div>
      </Card>
    </>
  );
}
