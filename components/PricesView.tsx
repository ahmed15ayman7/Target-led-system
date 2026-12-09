'use client';

import { useEffect, useRef, useState } from 'react';
import { setFactoryPrice, setPackagingPrice, setProductPrice } from '@/app/actions';
import { money, num } from '@/lib/format';
import type { Packaging, Product, ProductCost } from '@/lib/types';

/**
 * His price list. Right to left: code, product, pieces per carton, factory price, the box
 * that goes on every piece, the carton the pieces are packed in, the packaging share per
 * piece, the cost, the wholesale price per piece, the profit per piece and the carton price.
 *
 * Four numbers are typed: the factory price, the wholesale price, and the price of the box
 * and of the carton. The box and carton prices belong to the packaging item, so every
 * product using the same box or carton moves with them; the header says so. Everything
 * else follows from what he types: تكلفة القطعة = سعر المصنع + سعر العلبة + (سعر الكرتونة ÷
 * قطع الكرتونة), and the profit and its percent follow the cost.
 *
 * Typing is never held up. A field saves itself in the background a moment after he stops
 * typing (and straight away when he leaves the field); nothing is disabled, no loader
 * appears, focus is never taken and the text he typed is what stays in the box. A save that
 * fails says so and leaves his number where he typed it.
 */
type Save = { key: string; run: () => Promise<{ ok: boolean; error?: string }>; onOk: () => void; label: string };

const clock = () => {
  const d = new Date();
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
};

export default function PricesView({
  products,
  costs,
  packaging,
  canEdit,
}: {
  products: Product[];
  costs: Record<string, ProductCost>;
  packaging: Record<string, Packaging>;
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
  const queued = useRef<Record<string, Save | null>>({});
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const k of Object.keys(t)) clearTimeout(t[k]);
    };
  }, []);

  const runSave = async (s: Save) => {
    if (busy.current[s.key]) {
      queued.current[s.key] = s;
      return;
    }
    busy.current[s.key] = true;
    setSaving((n) => n + 1);
    const res = await s.run();
    busy.current[s.key] = false;
    setSaving((n) => Math.max(0, n - 1));
    if (res.ok) {
      s.onOk();
      setError(null);
      setSavedAt(clock());
    } else {
      setError(`${s.label}: ${res.error ?? 'مش قادر أحفظ.'} الرقم اللي كتبته لسه مكانه، جرّب تاني.`);
    }
    const q = queued.current[s.key];
    if (q) {
      queued.current[s.key] = null;
      void runSave(q);
    }
  };

  const schedule = (key: string, build: () => Save) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => {
      delete timers.current[key];
      void runSave(build());
    }, 900);
  };

  const flush = (key: string, build: () => Save) => {
    clearTimeout(timers.current[key]);
    delete timers.current[key];
    if (draftRef.current[key] !== undefined) void runSave(build());
  };

  // ---------------------------------------------------------------- price fields
  const productBase = (p: Product, field: 'factory' | 'wholesale') =>
    field === 'factory' ? Number(p.factory_price) : Number(p.wholesale_price);
  const productValue = (p: Product, field: 'factory' | 'wholesale') =>
    committed[p.id + ':' + field] ?? productBase(p, field);

  const productSave = (p: Product, field: 'factory' | 'wholesale'): Save => {
    const key = p.id + ':' + field;
    const value = num(draftRef.current[key] ?? '');
    return {
      key,
      label: p.name,
      run: () =>
        field === 'factory'
          ? setFactoryPrice({ product_id: p.id, price: value })
          : setProductPrice({ product_id: p.id, price: value, confirmed: false, source: 'temporary' }),
      onOk: () => setCommitted((c) => ({ ...c, [key]: value })),
    };
  };

  const productChanged = (p: Product, field: 'factory' | 'wholesale') => {
    const key = p.id + ':' + field;
    const raw = draftRef.current[key];
    if (raw === undefined || raw.trim() === '') return false;
    const value = num(raw);
    if (!Number.isFinite(value) || value === productValue(p, field)) return false;
    if (field === 'wholesale' && !(value > 0)) {
      setError(`${p.name}: سعر الجملة لازم يكون أكبر من صفر.`);
      return false;
    }
    if (field === 'factory' && value < 0) {
      setError(`${p.name}: سعر المصنع مش ممكن يكون بالسالب.`);
      return false;
    }
    return true;
  };

  // ---------------------------------------------------------------- packaging fields
  const packBase = (id: string) => Number(packaging[id]?.price ?? 0);
  const packValue = (id: string) => committed[id] ?? packBase(id);

  const packSave = (id: string): Save => {
    const value = num(draftRef.current[id] ?? '');
    return {
      key: id,
      label: packaging[id]?.name ?? 'التغليف',
      run: () => setPackagingPrice({ packaging_id: id, price: value }),
      onOk: () => setCommitted((c) => ({ ...c, [id]: value })),
    };
  };

  const packChanged = (id: string) => {
    const raw = draftRef.current[id];
    if (raw === undefined || raw.trim() === '') return false;
    const value = num(raw);
    if (!Number.isFinite(value) || value === packValue(id)) return false;
    if (value < 0) {
      setError(`${packaging[id]?.name ?? 'التغليف'}: السعر مش ممكن يكون بالسالب.`);
      return false;
    }
    return true;
  };

  // ---------------------------------------------------------------- cells
  const productCell = (p: Product, which: 'factory' | 'wholesale', label: string) => {
    const key = p.id + ':' + which;
    const value = productValue(p, which);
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
          style={{ width: 76 }}
          title="اكتب السعر، بيتحفظ لوحده"
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => ({ ...d, [key]: v }));
            schedule(key, () => productSave(p, which));
          }}
          onBlur={() => {
            if (productChanged(p, which)) flush(key, () => productSave(p, which));
            else {
              clearTimeout(timers.current[key]);
              delete timers.current[key];
            }
          }}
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

  const packCell = (p: Product, which: 'box' | 'carton', label: string) => {
    const id = which === 'box' ? p.box_id : p.carton_id;
    if (!id || !packaging[id]) {
      return (
        <td data-label={label}>
          <span className="sub" style={{ whiteSpace: 'nowrap' }}>مش مربوط بتغليف</span>
        </td>
      );
    }
    const value = packValue(id);
    const item = packaging[id];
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
          className="cell"
          value={draft[id] ?? (value ? String(value) : '')}
          inputMode="decimal"
          style={{ width: 70 }}
          title={`${item.name} — بيتحفظ لوحده، وكل صنف بيستخدمه بيتحرك معاه`}
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => ({ ...d, [id]: v }));
            schedule(id, () => packSave(id));
          }}
          onBlur={() => {
            if (packChanged(id)) flush(id, () => packSave(id));
            else {
              clearTimeout(timers.current[id]);
              delete timers.current[id];
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </td>
    );
  };

  const confirmPrice = async (p: Product) => {
    setError(null);
    setSaving((n) => n + 1);
    const res = await setProductPrice({
      product_id: p.id,
      price: productValue(p, 'wholesale'),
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

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <span className="pill mute">{saving > 0 ? 'بيتحفظ…' : savedAt ? `اتحفظ ${savedAt}` : 'الحفظ لوحده'}</span>
        <span className="muted" style={{ fontSize: 13 }}>
          السعر بيتحفظ في الخلفية بعد ما تسيب الكتابة بلحظة، أو لما تطلع من الخانة. مفيش زرار حفظ ومفيش
          انتظار.
        </span>
      </div>

      {error ? <div className="alert bad">{error}</div> : null}

      <p className="sub" style={{ marginTop: 0 }}>
        تكلفة القطعة = سعر المصنع + سعر العلبة + (سعر الكرتونة ÷ عدد القطع في الكرتونة). سعر العلبة
        والكرتونة بيتحفظ على التغليف نفسه، فأي صنف بيستخدم نفس العلبة أو الكرتونة بيتحرك معاه. الربح نسبة
        على التكلفة، وسعر الكرتونة = سعر الجملة للقطعة × عدد القطع.
      </p>

      <div className="tbl-wrap cards">
        <table className="prices">
          <thead>
            <tr>
              <th>كود</th>
              <th style={{ minWidth: 160 }}>الصنف</th>
              <th className="n">قطعة/كرتونة</th>
              <th className="n">سعر المصنع</th>
              <th className="n">سعر العلبة للتغليف</th>
              <th className="n">سعر الكرتونة (تغليف)</th>
              <th className="n">تغليف/قطعة</th>
              <th className="n">التكلفة</th>
              <th className="n">سعر الجملة للقطعة</th>
              <th className="n">ربح القطعة</th>
              <th className="n">سعر الكرتونة</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const perCarton = Number(p.per_carton) || 1;
              const factory = productValue(p, 'factory');
              const wholesale = productValue(p, 'wholesale');
              const boxId = p.box_id && packaging[p.box_id] ? p.box_id : null;
              const cartonId = p.carton_id && packaging[p.carton_id] ? p.carton_id : null;
              const box = boxId ? packValue(boxId) : null;
              const carton = cartonId ? packValue(cartonId) : null;
              const known = box !== null && carton !== null && box > 0 && carton > 0;
              const share = known ? box + carton / perCarton : null;
              const cost = share !== null ? factory + share : null;
              const profit = cost !== null ? wholesale - cost : null;
              const pct = cost !== null && cost > 0 && profit !== null ? Math.round((profit / cost) * 100) : null;
              return (
                <tr key={p.id}>
                  <td className="code" data-label="كود">{p.code}</td>
                  <td data-label="الصنف" style={{ minWidth: 160 }}>
                    {p.name}
                    {p.in_store ? <div className="sub" style={{ whiteSpace: 'nowrap' }}>في المتجر</div> : null}
                  </td>
                  <td className="n" data-label="قطعة/كرتونة">{p.per_carton ? p.per_carton : '—'}</td>
                  {productCell(p, 'factory', 'سعر المصنع')}
                  {packCell(p, 'box', 'سعر العلبة للتغليف')}
                  {packCell(p, 'carton', 'سعر الكرتونة (تغليف)')}
                  <td className="n" data-label="تغليف/قطعة">
                    {share !== null ? money(Math.round(share * 100) / 100) : <span className="pill warn">غير معروف</span>}
                  </td>
                  <td className="n" data-label="التكلفة">
                    <b>{cost !== null ? money(Math.round(cost * 100) / 100) : '—'}</b>
                  </td>
                  {productCell(p, 'wholesale', 'سعر الجملة للقطعة')}
                  <td className="n" data-label="ربح القطعة">
                    {profit !== null ? (
                      <span className="pill ok" style={{ whiteSpace: 'nowrap' }}>
                        {money(Math.round(profit * 100) / 100)}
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
