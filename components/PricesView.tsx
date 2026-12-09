'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setFactoryPrice, setProductPrice } from '@/app/actions';
import { money, num } from '@/lib/format';
import type { Product, ProductCost } from '@/lib/types';

/**
 * His price list. Nine columns, right to left: code, product, pieces per carton,
 * factory price, packaging per piece, cost, wholesale per piece, profit per piece,
 * carton price.
 *
 * Two numbers are typed: the factory price and the wholesale price. Everything else is
 * worked out by the database view, including the packaging share (box + carton divided
 * over the pieces) and the carton price (wholesale x pieces). Profit is markup on cost,
 * in pounds and as a whole percent, which is what his mock shows.
 *
 * No save buttons: an edit commits when the field is left or Enter is pressed. A price
 * still marked مؤقت stays marked, and clicking that pill confirms it.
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

  const commitPrice = (p: Product, field: 'factory' | 'wholesale', raw: string) => {
    const key = p.id + ':' + field;
    const current = field === 'factory' ? Number(p.factory_price) : Number(p.wholesale_price);
    const value = num(raw);
    if (raw.trim() === '' || !Number.isFinite(value) || value === current) return;
    if (field === 'wholesale' && !(value > 0)) {
      setError('سعر الجملة لازم يكون أكبر من صفر.');
      return;
    }
    if (field === 'factory' && value < 0) {
      setError('سعر المصنع مش ممكن يكون بالسالب.');
      return;
    }
    setError(null);
    setToast(null);
    start(async () => {
      const res =
        field === 'factory'
          ? await setFactoryPrice({ product_id: p.id, price: value })
          : await setProductPrice({ product_id: p.id, price: value, confirmed: false, source: 'temporary' });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ.');
        return;
      }
      setToast(`${p.name}: اتحفظ.`);
      setDraft((d) => {
        const next = { ...d };
        delete next[key];
        return next;
      });
      router.refresh();
    });
  };

  const confirmPrice = (p: Product) => {
    setError(null);
    setToast(null);
    start(async () => {
      const res = await setProductPrice({
        product_id: p.id,
        price: Number(p.wholesale_price),
        confirmed: true,
        source: 'owner-confirmed',
      });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أأكد السعر.');
        return;
      }
      setToast(`${p.name}: السعر اتأكد.`);
      router.refresh();
    });
  };

  const field = (p: Product, which: 'factory' | 'wholesale', label: string) => {
    const key = p.id + ':' + which;
    const value = which === 'factory' ? Number(p.factory_price) : Number(p.wholesale_price);
    if (!canEdit) {
      return (
        <td className="n" data-label={label}>
          {value ? money(value) : '—'}
        </td>
      );
    }
    return (
      <td data-label={label}>
        <input
          value={draft[key] ?? (value ? String(value) : '')}
          inputMode="decimal"
          style={{ width: 82 }}
          disabled={pending}
          title="اكتب السعر واطلع من الخانة، أو دوس Enter"
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
          onBlur={(e) => commitPrice(p, which, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        {which === 'wholesale' && p.wholesale_price_confirmed === false ? (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="pill warn"
              style={{ border: 0, cursor: 'pointer' }}
              disabled={pending}
              title="السعر لسه مؤقت، دوس عشان تأكده"
              onClick={() => confirmPrice(p)}
            >
              مؤقت
            </button>
          </div>
        ) : null}
      </td>
    );
  };

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <p className="sub" style={{ marginTop: 0 }}>
        السعر بيتحفظ لوحده لما تطلع من الخانة أو تدوس Enter. تكلفة القطعة = سعر المصنع + تغليف
        القطعة، والتغليف = سعر العلبة + (سعر الكرتونة ÷ عدد القطع في الكرتونة). الربح نسبة على
        التكلفة. سعر الكرتونة = سعر الجملة للقطعة × عدد القطع.
      </p>

      <div className="tbl-wrap cards">
        <table>
          <thead>
            <tr>
              <th>كود</th>
              <th style={{ minWidth: 170 }}>الصنف</th>
              <th className="n">قطعة/كرتونة</th>
              <th className="n">سعر المصنع</th>
              <th className="n">تغليف/قطعة</th>
              <th className="n">التكلفة</th>
              <th className="n">سعر الجملة للقطعة</th>
              <th className="n">ربح القطعة</th>
              <th className="n">سعر الكرتونة</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const c = costs[p.id];
              const known = c?.cost_known === true;
              const confirmed = p.wholesale_price_confirmed !== false;
              return (
                <tr key={p.id}>
                  <td className="code" data-label="كود">{p.code}</td>
                  <td data-label="الصنف" style={{ minWidth: 170 }}>
                    {p.name}
                    {p.in_store ? <div className="sub" style={{ whiteSpace: 'nowrap' }}>في المتجر</div> : null}
                  </td>
                  <td className="n" data-label="قطعة/كرتونة">{p.per_carton ? p.per_carton : '—'}</td>
                  {field(p, 'factory', 'سعر المصنع')}
                  <td className="n" data-label="تغليف/قطعة">
                    {known && c?.pack_cost !== null && c?.pack_cost !== undefined ? (
                      money(c.pack_cost)
                    ) : (
                      <span className="pill warn">غير معروف</span>
                    )}
                  </td>
                  <td className="n" data-label="التكلفة">
                    <b>{known && c?.unit_cost !== null && c?.unit_cost !== undefined ? money(c.unit_cost) : '—'}</b>
                  </td>
                  {field(p, 'wholesale', 'سعر الجملة للقطعة')}
                  <td className="n" data-label="ربح القطعة">
                    {known && c?.profit_piece !== null && c?.profit_piece !== undefined ? (
                      <span className="pill ok" style={{ whiteSpace: 'nowrap' }}>
                        {money(c.profit_piece)}
                        {c.profit_pct !== null && c.profit_pct !== undefined ? ` · ${c.profit_pct}%` : ''}
                      </span>
                    ) : (
                      <span className="pill warn">غير معروف</span>
                    )}
                  </td>
                  <td className="n" data-label="سعر الكرتونة">
                    {c?.carton_price ? money(c.carton_price) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

    </>
  );
}
