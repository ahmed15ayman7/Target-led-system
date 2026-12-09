'use client';

import { useEffect, useRef, useState } from 'react';
import { setFactoryPrice, setProductPrice } from '@/app/actions';
import { money, num } from '@/lib/format';
import type { Product, ProductCost } from '@/lib/types';

/**
 * His price list. Nine columns, right to left: code, product, pieces per carton,
 * factory price, packaging per piece, cost, wholesale per piece, profit per piece,
 * carton price.
 *
 * Two numbers are typed: the factory price and the wholesale price. Everything else is
 * worked out from them, including the packaging share (box + carton divided over the
 * pieces) and the carton price (wholesale x pieces). Profit is markup on cost, in pounds
 * and as a whole percent, which is what his mock shows.
 *
 * Typing is never held up. A field saves itself in the background a moment after he
 * stops typing (and straight away when he leaves the field); nothing is disabled, no
 * loader appears, focus is never taken and the text he typed is what stays in the box.
 * A save that fails says so and leaves his number where he typed it.
 */
type Field = 'factory' | 'wholesale';

const clock = () => {
  const d = new Date();
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
};

export default function PricesView({
  products,
  costs,
  canEdit,
}: {
  products: Product[];
  costs: Record<string, ProductCost>;
  canEdit: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [committed, setCommitted] = useState<Record<string, number>>({});
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);

  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const busy = useRef<Record<string, boolean>>({});
  const queued = useRef<Record<string, { p: Product; field: Field; raw: string } | null>>({});
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const k of Object.keys(t)) clearTimeout(t[k]);
    };
  }, []);

  const base = (p: Product, field: Field) =>
    field === 'factory' ? Number(p.factory_price) : Number(p.wholesale_price);

  const current = (p: Product, field: Field) => committed[p.id + ':' + field] ?? base(p, field);

  const persist = async (p: Product, field: Field, raw: string) => {
    const key = p.id + ':' + field;
    const value = num(raw);
    if (raw.trim() === '') return;
    if (!Number.isFinite(value) || value === current(p, field)) return;
    if (field === 'wholesale' && !(value > 0)) {
      setError(`${p.name}: سعر الجملة لازم يكون أكبر من صفر. الرقم اللي كتبته لسه مكانه.`);
      return;
    }
    if (field === 'factory' && value < 0) {
      setError(`${p.name}: سعر المصنع مش ممكن يكون بالسالب.`);
      return;
    }
    if (busy.current[key]) {
      queued.current[key] = { p, field, raw };
      return;
    }
    busy.current[key] = true;
    setSaving((n) => n + 1);
    const res =
      field === 'factory'
        ? await setFactoryPrice({ product_id: p.id, price: value })
        : await setProductPrice({ product_id: p.id, price: value, confirmed: false, source: 'temporary' });
    busy.current[key] = false;
    setSaving((n) => Math.max(0, n - 1));
    if (res.ok) {
      setCommitted((c) => ({ ...c, [key]: value }));
      setError(null);
      setSavedAt(clock());
    } else {
      setError(`${p.name}: ${res.error ?? 'مش قادر أحفظ.'} الرقم اللي كتبته لسه مكانه، جرّب تاني.`);
    }
    const q = queued.current[key];
    if (q) {
      queued.current[key] = null;
      void persist(q.p, q.field, q.raw);
    }
  };

  const schedule = (p: Product, field: Field, raw: string) => {
    const key = p.id + ':' + field;
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => {
      delete timers.current[key];
      const latest = draftRef.current[key];
      void persist(p, field, latest ?? raw);
    }, 900);
  };

  const flush = (p: Product, field: Field) => {
    const key = p.id + ':' + field;
    clearTimeout(timers.current[key]);
    delete timers.current[key];
    const latest = draftRef.current[key];
    if (latest !== undefined) void persist(p, field, latest);
  };

  const confirmPrice = async (p: Product) => {
    setError(null);
    setSaving((n) => n + 1);
    const res = await setProductPrice({
      product_id: p.id,
      price: current(p, 'wholesale'),
      confirmed: true,
      source: 'owner-confirmed',
    });
    setSaving((n) => Math.max(0, n - 1));
    if (res.ok) {
      setConfirmed((c) => ({ ...c, [p.id]: true }));
      setSavedAt(clock());
    } else {
      setError(`${p.name}: ${res.error ?? 'مش قادر أأكد السعر.'}`);
    }
  };

  const field = (p: Product, which: Field, label: string) => {
    const key = p.id + ':' + which;
    const value = current(p, which);
    if (!canEdit) {
      return (
        <td className="n" data-label={label}>
          {value ? money(value) : '—'}
        </td>
      );
    }
    const isTemp = which === 'wholesale' && !(confirmed[p.id] ?? p.wholesale_price_confirmed !== false);
    return (
      <td data-label={label}>
        <input
          className="cell"
          value={draft[key] ?? (value ? String(value) : '')}
          inputMode="decimal"
          style={{ width: 82 }}
          title="اكتب السعر، بيتحفظ لوحده"
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => ({ ...d, [key]: v }));
            schedule(p, which, v);
          }}
          onBlur={() => flush(p, which)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        {isTemp ? (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="pill warn"
              style={{ border: 0, cursor: 'pointer' }}
              title="السعر لسه مؤقت، دوس عشان تأكده"
              onClick={() => void confirmPrice(p)}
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
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 10,
          flexWrap: 'wrap',
        }}
      >
        <span className="pill mute">{saving > 0 ? 'بيتحفظ…' : savedAt ? `اتحفظ ${savedAt}` : 'الحفظ لوحده'}</span>
        <span className="muted" style={{ fontSize: 13 }}>
          السعر بيتحفظ في الخلفية بعد ما تسيب الكتابة بلحظة، أو لما تطلع من الخانة. مفيش زرار حفظ ومفيش
          انتظار.
        </span>
      </div>

      {error ? <div className="alert bad">{error}</div> : null}

      <p className="sub" style={{ marginTop: 0 }}>
        تكلفة القطعة = سعر المصنع + تغليف القطعة، والتغليف = سعر العلبة + (سعر الكرتونة ÷ عدد القطع في
        الكرتونة). الربح نسبة على التكلفة. سعر الكرتونة = سعر الجملة للقطعة × عدد القطع.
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
              const pack = c?.pack_cost ?? null;
              const factory = current(p, 'factory');
              const wholesale = current(p, 'wholesale');
              const perCarton = Number(p.per_carton) || 1;
              const known = c?.cost_known === true && pack !== null;
              const cost = known ? factory + Number(pack) : null;
              const profit = cost !== null ? wholesale - cost : null;
              const pct = cost !== null && cost > 0 && profit !== null ? Math.round((profit / cost) * 100) : null;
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
                    {known ? money(pack) : <span className="pill warn">غير معروف</span>}
                  </td>
                  <td className="n" data-label="التكلفة">
                    <b>{cost !== null ? money(cost) : '—'}</b>
                  </td>
                  {field(p, 'wholesale', 'سعر الجملة للقطعة')}
                  <td className="n" data-label="ربح القطعة">
                    {profit !== null ? (
                      <span className="pill ok" style={{ whiteSpace: 'nowrap' }}>
                        {money(profit)}
                        {pct !== null ? ` · ${pct}%` : ''}
                      </span>
                    ) : (
                      <span className="pill warn">غير معروف</span>
                    )}
                  </td>
                  <td className="n" data-label="سعر الكرتونة">{wholesale ? money(wholesale * perCarton) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
