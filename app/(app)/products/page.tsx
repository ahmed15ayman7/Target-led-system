import { requireRole } from '@/lib/auth';
import { loadPackaging, loadProductCosts, loadProducts } from '@/lib/data';
import { Card, Empty, Tile } from '@/components/ui';
import PricesView from '@/components/PricesView';

export const dynamic = 'force-dynamic';

export default async function ProductsPage() {
  const auth = await requireRole(['owner', 'accountant', 'warehouse']);
  const [products, costs, packagingRows] = await Promise.all([
    loadProducts(auth.db, auth.profile.role),
    loadProductCosts(auth.db),
    loadPackaging(auth.db),
  ]);
  // the box and carton prices belong to the packaging items, so the price list edits them by id
  const packaging = Object.fromEntries(packagingRows.map((k) => [k.id, k]));
  const canEdit = auth.profile.role === 'owner' || auth.profile.role === 'accountant';

  const active = products.filter((p) => p.active);
  const temporary = active.filter((p) => Number(p.wholesale_price) > 0 && p.wholesale_price_confirmed === false);
  const missing = active.filter((p) => !Number(p.wholesale_price));

  return (
    <>
      <div className="page-head">
        <div>
          <h2>الأصناف والأسعار</h2>
          <p>
            كل تغيير في السعر بيتحفظ بتاريخه، والسعر القديم بيفضل في السجل. السعر «المؤقت» هو اللي لسه
            محتاج تأكيد المالك.
          </p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="أصناف شغّالة" value={String(active.length)} tone="lead" />
        <Tile label="أسعار مؤقتة" value={String(temporary.length)} tone={temporary.length ? 'bad' : undefined} note="محتاجة تأكيد" />
        <Tile label="بدون سعر جملة" value={String(missing.length)} />
        <Tile label="كل الأصناف" value={String(products.length)} />
      </div>

      <Card title="قائمة الأسعار">
        {products.length === 0 ? (
          <Empty title="مفيش أصناف">ضيف أصناف من الإعدادات.</Empty>
        ) : (
          <PricesView products={products} costs={costs} packaging={packaging} canEdit={canEdit} />
        )}
      </Card>
    </>
  );
}
