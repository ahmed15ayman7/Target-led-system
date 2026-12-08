import { requireAuth } from '@/lib/auth';
import { todayCairo } from '@/lib/format';
import { loadPackaging, loadParties, loadProducts, loadStock, loadStoreOrders, loadVans } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { Card, Empty, Tile } from '@/components/ui';
import OrdersView from '@/components/OrdersView';

export const dynamic = 'force-dynamic';

export default async function OrdersPage() {
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const [orders, products, packaging, parties, vans, stockRows, open] = await Promise.all([
    loadStoreOrders(db),
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadParties(db, 'customer'),
    loadVans(db, true),
    loadStock(db),
    loadOpenAll(db),
  ]);

  const stock: Record<string, number> = {};
  for (const r of stockRows) {
    if (r.van_id) continue;
    stock[r.product_id] = (stock[r.product_id] ?? 0) + Number(r.qty);
  }
  const overdueByParty: Record<string, number> = {};
  for (const o of open) {
    if (o.due < today) overdueByParty[o.party_id] = (overdueByParty[o.party_id] ?? 0) + 1;
  }

  const canConvert = auth.profile.role === 'owner' || auth.profile.role === 'accountant';
  const fresh = orders.filter((o) => o.status === 'new');

  return (
    <>
      <div className="page-head">
        <div>
          <h2>طلبات المتجر</h2>
          <p>الطلب بيتحول لفاتورة بيع بضغطة، والكميات بتتعبّى لوحدها بالكراتين اللي العميل طلبها.</p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="طلبات جديدة" value={String(fresh.length)} tone={fresh.length ? 'lead' : undefined} />
        <Tile label="كل الطلبات" value={String(orders.length)} />
        <Tile label="اتحولت لفواتير" value={String(orders.filter((o) => o.status === 'converted').length)} />
        <Tile label="ملغية" value={String(orders.filter((o) => o.status === 'cancelled').length)} />
      </div>

      <Card title="الطلبات">
        {orders.length === 0 ? (
          <Empty title="مفيش طلبات لسه">الطلبات اللي بتيجي من صفحة المتجر هتظهر هنا.</Empty>
        ) : (
          <OrdersView
            orders={orders}
            products={products}
            packaging={packaging}
            parties={parties}
            vans={vans}
            stock={stock}
            overdueByParty={overdueByParty}
            today={today}
            canConvert={canConvert}
          />
        )}
      </Card>
    </>
  );
}
