import { requireRole } from '@/lib/auth';
import { loadLastPriceChange, loadPackaging, loadProductCosts, loadProducts } from '@/lib/data';
import { Card, Empty, Tile } from '@/components/ui';
import PricesView from '@/components/PricesView';
import ProductForm from '@/components/ProductForm';

export const dynamic = 'force-dynamic';

export default async function ProductsPage() {
  const auth = await requireRole(['owner', 'accountant', 'warehouse']);
  const [products, costs, packagingRows, lastUpdate] = await Promise.all([
    loadProducts(auth.db, auth.profile.role),
    loadProductCosts(auth.db),
    loadPackaging(auth.db),
    loadLastPriceChange(auth.db),
  ]);
  // the box and carton prices belong to the packaging items, so the price list edits them by id
  const packaging = Object.fromEntries(packagingRows.map((k) => [k.id, k]));
  const canEdit = auth.profile.role === 'owner' || auth.profile.role === 'accountant';

  const active = products.filter((p) => p.active);
  // next free code, so a new item opens with one already filled in
  const nums = products
    .map((p) => /^(\w*?)(\d+)$/.exec(String(p.code ?? '')))
    .filter(Boolean)
    .map((m) => Number(m![2]));
  const nextCode = 'p' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0');
  const missing = active.filter((p) => !Number(p.wholesale_price));

  return (
    <>
      <div className="page-head">
        <div>
          <h2>الأصناف والأسعار</h2>
        </div>
        <ProductForm packaging={packagingRows} nextCode={nextCode} canEdit={canEdit} />
      </div>

      <div className="tiles">
        <Tile label="أصناف شغّالة" value={String(active.length)} tone="lead" />
        <Tile label="بدون سعر جملة" value={String(missing.length)} />
        <Tile label="كل الأصناف" value={String(products.length)} />
      </div>

      <Card title="قائمة الأسعار">
        {products.length === 0 ? (
          <Empty title="مفيش أصناف">ضيف أصناف من الإعدادات.</Empty>
        ) : (
          <PricesView products={products} costs={costs} packaging={packaging} canEdit={canEdit} lastUpdate={lastUpdate} />
        )}
      </Card>
    </>
  );
}
