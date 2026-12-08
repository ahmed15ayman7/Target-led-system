'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setProductPrice } from '@/app/actions';
import { money, num, r2 } from '@/lib/format';
import type { Product } from '@/lib/types';

export default function PricesView({ products, canEdit }: { products: Product[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const save = (p: Product, confirmed: boolean) => {
    const value = draft[p.id] !== undefined ? num(draft[p.id]) : Number(p.wholesale_price);
    if (!(value > 0)) {
      setError('السعر لازم يكون أكبر من صفر.');
      return;
    }
    setError(null);
    setToast(null);
    start(async () => {
      const res = await setProductPrice({
        product_id: p.id,
        price: value,
        confirmed,
        source: confirmed ? 'owner-confirmed' : 'temporary',
      });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ السعر.');
        return;
      }
      setToast(`${p.name}: السعر اتحفظ${confirmed ? ' ومؤكد' : ' كمؤقت'}.`);
      setDraft((d) => {
        const next = { ...d };
        delete next[p.id];
        return next;
      });
      router.refresh();
    });
  };

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>الكود</th>
              <th>الصنف</th>
              <th className="n">سعر المصنع</th>
              <th className="n">سعر الكرتونة</th>
              <th className="n">سعر الجملة</th>
              <th className="n">الربح</th>
              <th>الحالة</th>
              {canEdit ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const wholesale = Number(p.wholesale_price);
              const factory = Number(p.factory_price);
              const profit = wholesale > 0 && factory > 0 ? r2(((wholesale - factory) / wholesale) * 100) : null;
              const confirmed = p.wholesale_price_confirmed !== false;
              return (
                <tr key={p.id}>
                  <td className="code">{p.code}</td>
                  <td>
                    {p.name}
                    <div className="sub">
                      {p.per_carton ? `${p.per_carton} / كرتونة` : 'بدون كرتونة'}
                      {p.in_store ? ' · في المتجر' : ''}
                    </div>
                  </td>
                  <td className="n">{factory ? money(factory) : '—'}</td>
                  <td className="n">{wholesale && p.per_carton ? money(r2(wholesale * Number(p.per_carton))) : '—'}</td>
                  <td className="n">
                    {canEdit ? (
                      <input
                        value={draft[p.id] ?? String(wholesale || '')}
                        inputMode="decimal"
                        style={{ width: 90 }}
                        onChange={(e) => setDraft((d) => ({ ...d, [p.id]: e.target.value }))}
                      />
                    ) : wholesale ? (
                      money(wholesale)
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="n">{profit === null ? '—' : profit + '%'}</td>
                  <td>{confirmed ? <span className="pill ok">مؤكد</span> : <span className="pill warn">مؤقت</span>}</td>
                  {canEdit ? (
                    <td>
                      <span className="inline">
                        <button className="btn sm" disabled={pending} onClick={() => save(p, false)}>
                          حفظ مؤقت
                        </button>
                        <button className="btn sm primary" disabled={pending} onClick={() => save(p, true)}>
                          حفظ وتأكيد
                        </button>
                      </span>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
