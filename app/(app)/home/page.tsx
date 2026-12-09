import Link from 'next/link';
import { requireAuth } from '@/lib/auth';
import { addDays, fmt0, longDateAr, money, todayCairo } from '@/lib/format';
import {
  loadBalances, loadExpenses, loadPackaging, loadParties, loadPayments, loadProducts,
  loadStock, loadStoreOrders, loadVans,
} from '@/lib/data';
import { loadInvoicesWithLines, loadOpenAll } from '@/lib/data-extra';
import { dayTotals, invoiceTotal } from '@/lib/rules';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const auth = await requireAuth();
  const db = auth.db;
  const role = auth.profile.role;
  const today = todayCairo();
  const monthStart = today.slice(0, 8) + '01';

  const [products, packaging, vans, parties, balances, monthInvoices, monthPayments, monthExpenses, newOrders, stock, open, outInvoices] =
    await Promise.all([
      loadProducts(db, role),
      loadPackaging(db),
      loadVans(db, true),
      loadParties(db),
      loadBalances(db),
      loadInvoicesWithLines(db, { type: 'sale', from: monthStart }),
      loadPayments(db, { from: monthStart }),
      loadExpenses(db, { from: monthStart }),
      loadStoreOrders(db, 'new'),
      loadStock(db),
      loadOpenAll(db),
      loadInvoicesWithLines(db, { status: ['out'], limit: 50 }),
    ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const packMap = new Map(packaging.map((p) => [p.id, p]));
  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const vanMap = new Map(vans.map((v) => [v.id, v]));
  const isCustomer = (id: string) => partyMap.get(id)?.type === 'customer';

  const salesOf = (from: string) =>
    monthInvoices
      .filter((i) => i.date >= from && i.status !== 'cancelled')
      .map((i) => ({ inv: i, lines: i.invoice_lines ?? [] }));

  const todayTotals = dayTotals({
    sales: salesOf(today).filter((s) => s.inv.date === today),
    customerPayments: monthPayments.filter((p) => p.date === today && isCustomer(p.party_id)),
    supplierPayments: monthPayments.filter((p) => p.date === today && !isCustomer(p.party_id)),
    expenses: monthExpenses.filter((e) => e.date === today),
    products: productMap,
    packaging: packMap,
  });

  const monthTotals = dayTotals({
    sales: salesOf(monthStart),
    customerPayments: monthPayments.filter((p) => isCustomer(p.party_id)),
    supplierPayments: monthPayments.filter((p) => !isCustomer(p.party_id)),
    expenses: monthExpenses,
    products: productMap,
    packaging: packMap,
  });

  const receivables = balances
    .filter((b) => isCustomer(b.party_id) && Number(b.balance) > 0)
    .reduce((s, b) => s + Number(b.balance), 0);
  const overdue = open.filter((o) => o.due < today);
  const overdueTotal = overdue.reduce((s, o) => s + Number(o.rest), 0);

  const totalStock = new Map<string, number>();
  for (const row of stock) {
    totalStock.set(row.product_id, (totalStock.get(row.product_id) ?? 0) + Number(row.qty));
  }
  const lowStock = products.filter((p) => p.active && totalStock.get(p.id) !== undefined && (totalStock.get(p.id) ?? 0) < Number(p.min_stock));
  const missingPrices = products.filter((p) => p.active && !Number(p.wholesale_price));
  const unconfirmedPrices = products.filter((p) => p.active && Number(p.wholesale_price) > 0 && p.wholesale_price_confirmed === false);

  const vanCards = vans.map((van) => {
    const sales = monthInvoices.filter((i) => i.date === today && i.van_id === van.id && i.status !== 'cancelled');
    const collected = monthPayments.filter((p) => p.date === today && p.van_id === van.id && isCustomer(p.party_id));
    const spent = monthExpenses.filter((e) => e.date === today && e.van_id === van.id);
    const total = sales.reduce((s, i) => s + invoiceTotal(i, i.invoice_lines ?? []), 0);
    const collectedTotal = collected.reduce((s, p) => s + Number(p.amount), 0);
    const spentTotal = spent.reduce((s, e) => s + Number(e.amount), 0);
    return { van, count: sales.length, total, collectedTotal, spentTotal, due: collectedTotal - spentTotal };
  });

  const attention = [
    { label: 'فواتير متأخرة', value: overdue.length, note: money(overdueTotal), href: '/credit', tone: overdue.length ? 'bad' : 'mute' },
    { label: 'طلبات متجر جديدة', value: newOrders.length, note: '', href: '/orders', tone: newOrders.length ? 'acc' : 'mute' },
    { label: 'فواتير مع المندوبين', value: outInvoices.length, note: '', href: '/sales?filter=out', tone: outInvoices.length ? 'info' : 'mute' },
    { label: 'أصناف بدون سعر جملة', value: missingPrices.length, note: '', href: '/products', tone: missingPrices.length ? 'warn' : 'mute' },
    { label: 'نواقص مخزون', value: lowStock.length, note: '', href: '/stock', tone: lowStock.length ? 'warn' : 'mute' },
  ] as const;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>الرئيسية</h2>
          <p>
            {longDateAr(today)} · {auth.profile.full_name}
          </p>
        </div>
        <div className="actions">
          <Link className="btn primary" href="/sales?new=1">فاتورة بيع</Link>
          <Link className="btn" href="/customers?pay=1">تحصيل</Link>
          <Link className="btn" href="/expenses?new=1">مصروف</Link>
          {auth.profile.role === 'driver' ? null : <Link className="btn" href="/vans?load=1">تحميل العربية</Link>}
          <Link className="btn" href="/vans?log=1">حركة للعربية</Link>
        </div>
      </div>

      <div className="sec-title">النهارده</div>
      <div className="tiles">
        <Tile label="مبيعات كاش" value={money(todayTotals.cashSales)} tone="lead" />
        <Tile label="مبيعات آجل" value={money(todayTotals.creditSales)} />
        <Tile label="التحصيل" value={money(todayTotals.collected)} tone="good" />
        <Tile label="المصاريف" value={money(todayTotals.expenses)} tone={todayTotals.expenses ? 'bad' : undefined} />
        <Tile label="صافي النقدية" value={money(todayTotals.netCash)} note="التحصيل − المصاريف" />
      </div>

      <div className="sec-title">الشهر · {monthStart.slice(0, 7)}</div>
      <div className="tiles">
        <Tile label="المبيعات" value={money(monthTotals.sales)} />
        <Tile label="تكلفة المبيعات" value={money(monthTotals.cost)} />
        <Tile
          label="مجمل الربح"
          value={monthTotals.costUnknown ? 'غير معروف' : money(monthTotals.gross)}
          tone={monthTotals.costUnknown ? 'bad' : 'good'}
          note={monthTotals.costUnknown ? 'فيه صنف من غير سعر تغليف' : undefined}
        />
        <Tile label="المصاريف" value={money(monthTotals.expenses)} />
        <Tile
          label="صافي الربح"
          value={monthTotals.costUnknown ? 'غير معروف' : money(monthTotals.gross - monthTotals.expenses)}
          tone={monthTotals.costUnknown ? 'bad' : 'good'}
          note={monthTotals.costUnknown ? 'فيه صنف من غير سعر تغليف' : undefined}
        />
        <Tile label="مستحقات عند العملاء" value={money(receivables)} note={overdue.length ? `${overdue.length} فاتورة متأخرة` : 'مفيش متأخرات'} />
      </div>

      <div className="grid g2">
        <Card title="محتاج انتباهك">
          <div className="list">
            {attention.map((row) => (
              <div className="row" key={row.label}>
                <div className="grow">
                  <b>{row.label}</b>
                  {row.note ? <div className="sub">{row.note}</div> : null}
                </div>
                <Pill tone={row.tone}>{fmt0(row.value)}</Pill>
                <Link className="btn sm ghost" href={row.href}>افتح</Link>
              </div>
            ))}
            {unconfirmedPrices.length ? (
              <div className="row">
                <div className="grow">
                  <b>أسعار جملة غير مؤكدة</b>
                  <div className="sub">الأسعار دي من النموذج ولسه محتاجة تأكيد من صاحب الشركة</div>
                </div>
                <Pill tone="warn">{fmt0(unconfirmedPrices.length)}</Pill>
                <Link className="btn sm ghost" href="/products">افتح</Link>
              </div>
            ) : null}
          </div>
        </Card>

        <Card title="العربيات النهارده">
          {vanCards.length === 0 ? (
            <Empty title="مفيش عربيات">ضيف عربية من صفحة العربية والتحركات.</Empty>
          ) : (
            <div className="list">
              {vanCards.map((v) => (
                <div className="row" key={v.van.id}>
                  <div className="grow">
                    <b>{v.van.name}</b>
                    <div className="sub">
                      {fmt0(v.count)} فاتورة · مبيعات {money(v.total)} · تحصيل {money(v.collectedTotal)} · مصاريف{' '}
                      {money(v.spentTotal)}
                    </div>
                  </div>
                  <Pill tone={v.due > 0 ? 'ok' : 'mute'}>المفروض {money(v.due)}</Pill>
                  <Link className="btn sm ghost" href={`/vans?van=${v.van.id}&date=${today}`}>افتح</Link>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
