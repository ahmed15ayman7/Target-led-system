import { requireAuth } from '@/lib/auth';
import { fmt0, localPhone, money, r2, todayCairo } from '@/lib/format';
import { loadInvoices, loadProducts, loadStock, loadVanDay, loadVans } from '@/lib/data';
import { loadInvoiceTotals } from '@/lib/data';
import { Card, Empty, Pill, Tile } from '@/components/ui';
import VanForms from '@/components/VanForms';
import type { VanDay } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function VansPage() {
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const [allVans, products, stock, todays] = await Promise.all([
    loadVans(db, true),
    loadProducts(db, auth.profile.role),
    loadStock(db),
    loadInvoices(db, { from: today, to: today }),
  ]);

  // A driver works one van: showing him the others would only invite mistakes.
  const vans = auth.profile.role === 'driver'
    ? allVans.filter((v) => v.id === auth.profile.van_id)
    : allVans;

  const totals = await loadInvoiceTotals(db, todays.map((i) => i.id));
  const days: VanDay[] = [];
  for (const v of vans) {
    const d = await loadVanDay(db, today, v.id);
    if (d) days.push(d);
  }

  const mainStock: Record<string, number> = {};
  for (const r of stock) {
    if (r.van_id) continue;
    mainStock[r.product_id] = (mainStock[r.product_id] ?? 0) + Number(r.qty);
  }
  const vanPieces = (vanId: string) =>
    stock.filter((r) => r.van_id === vanId).reduce((s, r) => s + Number(r.qty), 0);
  const vanSales = (vanId: string) => todays.filter((i) => i.van_id === vanId && i.status !== 'cancelled');
  const vanCash = (vanId: string) =>
    r2(vanSales(vanId).filter((i) => i.pay_type === 'cash').reduce((s, i) => s + Number(totals.get(i.id)?.total ?? 0), 0));
  const vanTotal = (vanId: string) =>
    r2(vanSales(vanId).reduce((s, i) => s + Number(totals.get(i.id)?.total ?? 0), 0));

  const totalPieces = vans.reduce((s, v) => s + vanPieces(v.id), 0);
  const totalCash = vans.reduce((s, v) => s + vanCash(v.id), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>العربية والتحركات</h2>
          <p>التحميل بينقل بضاعة من المخزن للعربية، وتقفيل اليوم بيسجل العداد والكاش المتسلّم.</p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="بضاعة في العربيات" value={fmt0(totalPieces)} note="قطعة" tone="lead" />
        <Tile label="كاش بيع النهاردة" value={money(totalCash)} />
        <Tile label="فواتير من العربيات" value={String(todays.filter((i) => i.van_id).length)} />
        <Tile label="تقفيل النهاردة" value={`${days.length} / ${vans.length}`} note="عربيات مقفّلة" />
      </div>

      <div className="grid g2">
        {vans.map((v) => {
          const d = days.find((x) => x.van_id === v.id);
          return (
            <Card key={v.id} title={v.name}>
              <div className="pad">
                {v.plate || v.driver_name || v.phone ? (
                  <div className="sub" style={{ marginBottom: 6 }}>
                    {v.plate ? (
                      <>
                        لوحة <b dir="ltr" style={{ unicodeBidi: 'isolate' }}>{v.plate}</b>
                      </>
                    ) : null}
                    {v.plate && v.driver_name ? ' · ' : null}
                    {v.driver_name ? <>المندوب <b>{v.driver_name}</b></> : null}
                    {v.phone ? (
                      <>
                        {' · '}
                        <b dir="ltr" style={{ unicodeBidi: 'isolate' }}>{localPhone(v.phone)}</b>
                      </>
                    ) : null}
                  </div>
                ) : null}
                <div className="row">
                  <div className="grow">
                    بضاعة: <b>{fmt0(vanPieces(v.id))}</b> قطعة · بيع: <b>{money(vanTotal(v.id))}</b> · كاش:{' '}
                    <b>{money(vanCash(v.id))}</b>
                  </div>
                  {d ? <Pill tone="ok">مقفّل</Pill> : <Pill tone="warn">مفتوح</Pill>}
                </div>
                {d ? (
                  <div className="sub" style={{ marginTop: 6 }}>
                    عداد {d.odo_start ?? '—'} ← {d.odo_end ?? '—'} · كاش متسلّم {d.cash_handed != null ? money(d.cash_handed) : '—'}
                  </div>
                ) : null}
                {vanSales(v.id).length ? (
                  <div className="sub" style={{ marginTop: 6 }}>
                    فواتير النهاردة: {vanSales(v.id).map((i) => i.no).join(' · ')}
                  </div>
                ) : (
                  <div className="sub" style={{ marginTop: 6 }}>مفيش بيع النهاردة.</div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {vans.length === 0 ? (
        <Card title="العربيات">
          <Empty title="مفيش عربيات">ضيف عربية من الإعدادات.</Empty>
        </Card>
      ) : null}

      <div style={{ height: 16 }} />

      <VanForms
        vans={vans}
        products={products}
        mainStock={mainStock}
        today={today}
        days={days}
        mode={auth.profile.role === 'driver' ? 'day' : 'all'}
      />
    </>
  );
}
