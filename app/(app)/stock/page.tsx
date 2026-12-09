import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import PackPriceCell from '@/components/PackPriceCell';
import { fmt0, money } from '@/lib/format';
import { loadPackStock, loadPackaging, loadProducts, loadStock, loadVans } from '@/lib/data';
import { Card, Empty, Pill } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function StockPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  // Warehouse and the office only: a driver's stock is on his van screen.
  const auth = await requireRole(['owner', 'accountant', 'warehouse']);
  const canEditPack = auth.profile.role === 'owner' || auth.profile.role === 'accountant';
  const db = auth.db;
  const { tab } = await searchParams;
  const view = tab === 'main' || tab === 'vans' ? tab : 'total';

  const [products, packaging, vans, stock, packStock] = await Promise.all([
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadVans(db, true),
    loadStock(db),
    loadPackStock(db),
  ]);

  const cell = (productId: string, vanId: string | null) => {
    const key = vanId ?? 'main';
    return stock
      .filter((s) => s.product_id === productId && (s.van_id ?? 'main') === key)
      .reduce((s, r) => s + Number(r.qty), 0);
  };
  const total = (productId: string) =>
    stock.filter((s) => s.product_id === productId).reduce((s, r) => s + Number(r.qty), 0);
  const packQty = new Map(packStock.map((p) => [p.packaging_id, Number(p.qty)]));

  const columns = view === 'total' ? [] : view === 'main' ? [{ id: null as string | null, name: 'المخزن الرئيسي' }] : vans.map((v) => ({ id: v.id as string | null, name: v.name }));

  return (
    <>
      <div className="page-head">
        <div>
          <h2>المخزن</h2>
          <p>الرصيد بيتحسب من الحركات، مش متخزن في عدّاد. البيع من غير رصيد مسموح مع تحذير.</p>
        </div>
        <div className="actions">
          <Link className="btn" href="/suppliers">استلام من المصنع</Link>
          <Link className="btn" href="/vans?load=1">تحميل عربية</Link>
        </div>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        <Link className={'chip' + (view === 'total' ? ' on' : '')} href="/stock">الإجمالي</Link>
        <Link className={'chip' + (view === 'main' ? ' on' : '')} href="/stock?tab=main">المخزن</Link>
        <Link className={'chip' + (view === 'vans' ? ' on' : '')} href="/stock?tab=vans">العربيات</Link>
      </div>

      <Card title="رصيد الأصناف">
        {products.length === 0 ? (
          <Empty title="مفيش أصناف">ضيف أصناف من صفحة الأصناف والأسعار.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>الصنف</th>
                  {view === 'total' ? <th className="n">الإجمالي</th> : columns.map((c) => <th key={c.name} className="n">{c.name}</th>)}
                  <th className="n">الحد الأدنى</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const t = total(p.id);
                  const low = t < Number(p.min_stock);
                  return (
                    <tr key={p.id}>
                      <td data-label="الكود" className="code">{p.code}</td>
                      <td data-label="الصنف">{p.name}</td>
                      {view === 'total' ? (
                        <td data-label="الإجمالي" className="n">{fmt0(t)}</td>
                      ) : (
                        columns.map((c) => (
                          <td key={c.name} className="n" data-label={c.name}>
                            {fmt0(cell(p.id, c.id))}
                          </td>
                        ))
                      )}
                      <td data-label="الحد الأدنى" className="n">{fmt0(p.min_stock)}</td>
                      <td>{low ? <Pill tone="warn">ناقص</Pill> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div style={{ height: 16 }} />

      <Card title="مخزن العلب والكراتين">
        <div className="tbl-wrap cards">
          <table>
            <thead>
              <tr>
                <th>الكود</th>
                <th>الخامة</th>
                <th>النوع</th>
                <th className="n">السعر</th>
                <th className="n">الرصيد</th>
                <th className="n">الحد الأدنى</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {packaging.map((k) => {
                const q = packQty.get(k.id) ?? 0;
                return (
                  <tr key={k.id}>
                    <td data-label="الكود" className="code">{k.code}</td>
                    <td data-label="الخامة">{k.name}</td>
                    <td data-label="النوع">{k.kind === 'box' ? 'علبة' : k.kind === 'carton' ? 'كرتونة' : 'أخرى'}</td>
                    <td data-label="السعر" className="n">
                      <PackPriceCell id={k.id} price={Number(k.price)} name={k.name} canEdit={canEditPack} />
                    </td>
                    <td data-label="الرصيد" className="n">{fmt0(q)}</td>
                    <td data-label="الحد الأدنى" className="n">{fmt0(k.min_stock)}</td>
                    <td>{q < Number(k.min_stock) ? <Pill tone="warn">ناقص</Pill> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
