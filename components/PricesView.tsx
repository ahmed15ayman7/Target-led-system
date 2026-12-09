'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setPackagingPrice, setProductPrice } from '@/app/actions';
import { money, num, r2 } from '@/lib/format';
import type { Product, ProductCost } from '@/lib/types';

/**
 * The price list. Two things drive a product's profit and both live outside the
 * product row: the box that goes on every piece and the carton divided over the
 * pieces inside it. They are the packaging items the product is linked to, so
 * editing one here moves every product that uses it, and the header says so.
 */
export default function PricesView({
  products,
  costs,
  canEdit,
}: {
  products: Product[];
  costs: Record<string, ProductCost>;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [packDraft, setPackDraft] = useState<Record<string, string>>({});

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

  const savePack = (p: Product, which: 'piece' | 'carton') => {
    const key = p.id + ':' + which;
    const id = which === 'piece' ? p.box_id : p.carton_id;
    if (!id) return;
    const raw = packDraft[key];
    const value = num(raw);
    if (raw === undefined || raw === '' || !(value >= 0)) {
      setError('سعر التغليف لازم يكون صفر أو أكبر.');
      return;
    }
    setError(null);
    setToast(null);
    start(async () => {
      const res = await setPackagingPrice({ packaging_id: id, price: value });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ سعر التغليف.');
        return;
      }
      setToast(`${p.name}: سعر ${which === 'piece' ? 'العلبة' : 'الكرتونة'} اتحفظ على التغليف نفسه، وكل صنف بيستخدمه اتحدّث.`);
      setPackDraft((d) => {
        const next = { ...d };
        delete next[key];
        return next;
      });
      router.refresh();
    });
  };

  const packCell = (p: Product, which: 'piece' | 'carton', label: string) => {
    const c = costs[p.id];
    const current = which === 'piece' ? c?.pack_cost_piece : c?.pack_cost_carton;
    const id = which === 'piece' ? p.box_id : p.carton_id;
    if (!id) {
      return (
        <td data-label={label}>
          <span className="sub">مش مربوط بتغليف</span>
        </td>
      );
    }
    if (!canEdit) return <td className="n" data-label={label}>{current === null || current === undefined ? '—' : money(current)}</td>;
    const key = p.id + ':' + which;
    return (
      <td data-label={label}>
        <span className="inline">
          <input
            value={packDraft[key] ?? (current === null || current === undefined ? '' : String(current))}
            inputMode="decimal"
            style={{ width: 76 }}
            placeholder="؟"
            onChange={(e) => setPackDraft((d) => ({ ...d, [key]: e.target.value }))}
          />
          <button className="btn sm" disabled={pending || packDraft[key] === undefined} onClick={() => savePack(p, which)}>
            حفظ
          </button>
        </span>
      </td>
    );
  };

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <p className="sub" style={{ marginTop: 0 }}>
        تكلفة القطعة = سعر المصنع + سعر العلبة + (سعر الكرتونة ÷ عدد القطع في الكرتونة). سعر العلبة
        والكرتونة بيتحفظ على التغليف نفسه، فأي صنف بيستخدم نفس العلبة أو الكرتونة بيتحرك معاه. لو صنف
        مش مربوط بتغليف أو التغليف من غير سعر، التكلفة والربح بيتكتبوا «غير معروف» بدل ما يتحسبوا صفر.
      </p>

      <div className="tbl-wrap cards">
        <table>
          <thead>
            <tr>
              <th>الكود</th>
              <th style={{ minWidth: 190 }}>الصنف</th>
              <th className="n">سعر المصنع</th>
              <th className="n">تغليف / قطعة</th>
              <th className="n">تغليف / كرتونة</th>
              <th className="n">تكلفة القطعة</th>
              <th className="n">سعر الكرتونة</th>
              <th className="n">سعر الجملة</th>
              <th className="n">الربح</th>
              <th>الحالة</th>
              {canEdit ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const c = costs[p.id];
              const wholesale = Number(p.wholesale_price);
              const factory = Number(p.factory_price);
              const confirmed = p.wholesale_price_confirmed !== false;
              const known = c?.cost_known === true;
              return (
                <tr key={p.id}>
                  <td className="code" data-label="الكود">{p.code}</td>
                  <td data-label="الصنف" style={{ minWidth: 190 }}>
                    {p.name}
                    <div className="sub" style={{ whiteSpace: 'nowrap' }}>
                      {p.per_carton ? `${p.per_carton} / كرتونة` : 'بدون كرتونة'}
                      {p.in_store ? ' · في المتجر' : ''}
                    </div>
                  </td>
                  <td className="n" data-label="سعر المصنع">{factory ? money(factory) : '—'}</td>
                  {packCell(p, 'piece', 'تغليف / قطعة')}
                  {packCell(p, 'carton', 'تغليف / كرتونة')}
                  <td className="n" data-label="تكلفة القطعة">
                    {known && c?.unit_cost !== null && c?.unit_cost !== undefined ? (
                      <>
                        {money(c.unit_cost)}
                        <div className="sub">
                          تغليف {money(Number(c.pack_cost ?? 0))}
                        </div>
                      </>
                    ) : (
                      <span className="pill warn">غير معروف</span>
                    )}
                  </td>
                  <td className="n" data-label="سعر الكرتونة">{wholesale && p.per_carton ? money(r2(wholesale * Number(p.per_carton))) : '—'}</td>
                  <td className="n" data-label="سعر الجملة">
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
                  <td className="n" data-label="الربح">
                    {known && c?.profit_pct !== null && c?.profit_pct !== undefined ? (
                      c.profit_pct + '%'
                    ) : (
                      <span className="pill warn">غير معروف</span>
                    )}
                  </td>
                  <td data-label="الحالة">{confirmed ? <span className="pill ok">مؤكد</span> : <span className="pill warn">مؤقت</span>}</td>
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
