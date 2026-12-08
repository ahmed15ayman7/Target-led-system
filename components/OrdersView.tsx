'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { setOrderStatus } from '@/app/actions';
import { dmy } from '@/lib/format';
import InvoiceEditor from '@/components/InvoiceEditor';
import type { Packaging, Party, Product, StoreOrder, Van } from '@/lib/types';

export default function OrdersView({
  orders, products, packaging, parties, vans, stock, overdueByParty, today, canConvert,
}: {
  orders: StoreOrder[];
  products: Product[];
  packaging: Packaging[];
  parties: Party[];
  vans: Van[];
  stock: Record<string, number>;
  overdueByParty: Record<string, number>;
  today: string;
  canConvert: boolean;
}) {
  const router = useRouter();
  const [converting, setConverting] = useState<StoreOrder | null>(null);

  if (converting) {
    const presetLines = converting.lines.map((l, i) => ({
      key: 'o' + i,
      product_id: l.ref,
      cartons: String(l.cartons ?? ''),
      qty: '',
      price: '',
    }));
    return (
      <InvoiceEditor
        products={products}
        packaging={packaging}
        parties={parties}
        vans={vans}
        stock={stock}
        today={today}
        initial={null}
        orderId={converting.id}
        presetLines={presetLines}
        overdueByParty={overdueByParty}
        onClose={() => {
          setConverting(null);
          router.refresh();
        }}
      />
    );
  }

  if (orders.length === 0) {
    return (
      <div className="empty">
        <b>مفيش طلبات</b>
        <div>الطلبات اللي بتيجي من المتجر هتظهر هنا.</div>
      </div>
    );
  }

  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>الكود</th>
            <th>التاريخ</th>
            <th>العميل</th>
            <th>المنطقة</th>
            <th className="n">أصناف</th>
            <th>الحالة</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="code">{o.id}</td>
              <td className="ltr">{dmy(o.created_at.slice(0, 10))}</td>
              <td>
                {o.name ?? '—'}
                {o.phone ? <div className="sub ltr">{o.phone}</div> : null}
              </td>
              <td>{o.area ?? '—'}</td>
              <td className="n">{o.lines.length}</td>
              <td>
                {o.status === 'new' ? (
                  <span className="pill warn">جديد</span>
                ) : o.status === 'converted' ? (
                  <span className="pill ok">اتحوّل لفاتورة</span>
                ) : (
                  <span className="pill mute">ملغي</span>
                )}
              </td>
              <td>
                {o.status === 'new' && canConvert ? (
                  <span className="inline">
                    <button className="btn sm primary" onClick={() => setConverting(o)}>
                      تحويل لفاتورة
                    </button>
                    <button
                      className="btn sm"
                      onClick={async () => {
                        await setOrderStatus(o.id, 'cancelled');
                        router.refresh();
                      }}
                    >
                      إلغاء
                    </button>
                  </span>
                ) : o.invoice_id ? (
                  <a className="btn sm" href={`/sales/${o.invoice_id}`}>الفاتورة</a>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
