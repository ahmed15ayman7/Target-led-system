'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveProduct } from '@/app/actions';
import { Card } from '@/components/ui';
import { num } from '@/lib/format';
import type { Packaging } from '@/lib/types';

type Draft = {
  code: string;
  name: string;
  group: 'lamp' | 'panel' | 'other';
  per_carton: string;
  factory_price: string;
  wholesale_price: string;
  box_id: string;
  carton_id: string;
  min_stock: string;
  in_store: boolean;
};

/**
 * صنف جديد.
 * A توريد can arrive with an item that has never been sold: without this form the
 * only way to record it was a hand-written database row, so a new lamp waited on
 * whoever could write one. The selling price is required here, because an item
 * created at zero is sellable at zero by mistake in the sale form.
 */
export default function ProductForm({
  packaging, nextCode, canEdit,
}: {
  packaging: Packaging[];
  nextCode: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const blank = useMemo<Draft>(() => ({
    code: nextCode, name: '', group: 'panel', per_carton: '', factory_price: '',
    wholesale_price: '', box_id: '', carton_id: '', min_stock: '', in_store: false,
  }), [nextCode]);
  const [f, setF] = useState<Draft>(blank);

  const boxes = packaging.filter((p) => p.kind === 'box');
  const cartons = packaging.filter((p) => p.kind === 'carton');
  const box = packaging.find((p) => p.id === f.box_id);
  const carton = packaging.find((p) => p.id === f.carton_id);

  const set = (k: keyof Draft, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  // the same sum the price list shows (rules §2): the cost needs both packaging items,
  // and without them the app treats the cost as unknown rather than dropping the packaging
  const perCarton = num(f.per_carton);
  const boxPrice = Number(box?.price ?? 0);
  const cartonPrice = Number(carton?.price ?? 0);
  const costKnown = boxPrice > 0 && cartonPrice > 0 && perCarton > 0;
  const cost = costKnown ? num(f.factory_price) + boxPrice + cartonPrice / perCarton : null;
  const price = num(f.wholesale_price);
  const margin = cost && cost > 0 && price > 0 ? ((price - cost) / cost) * 100 : null;

  const save = () => {
    setError(null);
    setToast(null);
    if (!f.name.trim()) return setError('اكتب اسم الصنف.');
    if (perCarton <= 0) return setError('اكتب عدد القطع في الكرتونة.');
    if (num(f.factory_price) <= 0) return setError('اكتب سعر المصنع للقطعة.');
    if (price <= 0) return setError('سعر الجملة مطلوب، مش ينفع يتسجل صفر.');
    start(async () => {
      const res = await saveProduct({
        code: f.code.trim(),
        name: f.name.trim(),
        group: f.group,
        per_carton: perCarton,
        factory_price: num(f.factory_price),
        wholesale_price: price,
        box_id: f.box_id || null,
        carton_id: f.carton_id || null,
        min_stock: num(f.min_stock),
        in_store: f.in_store,
        active: true,
      });
      if (!res.ok) {
        setError(res.error ?? 'حصلت مشكلة.');
        return;
      }
      setToast(`الصنف اتضاف: ${f.name.trim()} (${f.code.trim()})`);
      setF({ ...blank, code: res.id ?? blank.code });
      setOpen(false);
      router.refresh();
    });
  };

  if (!canEdit) return null;

  if (!open) {
    return (
      <div className="actions">
        {toast ? <span className="pill ok">{toast}</span> : null}
        <button className="btn primary" type="button" onClick={() => { setToast(null); setError(null); setOpen(true); }}>
          صنف جديد
        </button>
      </div>
    );
  }

  return (
    <Card
      title="صنف جديد"
      actions={<button className="btn sm ghost" type="button" onClick={() => setOpen(false)}>إغلاق</button>}
    >
      {error ? <div className="note bad">{error}</div> : null}
      <div className="form-row pad">
        <div className="field">
          <label>الكود</label>
          <input value={f.code} onChange={(e) => set('code', e.target.value)} placeholder="p23" />
        </div>
        <div className="field span">
          <label>الصنف</label>
          <input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="بلفونيرة 40 وات خارج بلاستيك أبيض" />
        </div>
        <div className="field">
          <label>المجموعة</label>
          <select value={f.group} onChange={(e) => set('group', e.target.value)}>
            <option value="lamp">لمبات</option>
            <option value="panel">بلفونيرات</option>
            <option value="other">أخرى</option>
          </select>
        </div>
        <div className="field">
          <label>قطعة / كرتونة</label>
          <input inputMode="numeric" value={f.per_carton} onChange={(e) => set('per_carton', e.target.value)} placeholder="14" />
        </div>
        <div className="field">
          <label>سعر المصنع للقطعة</label>
          <input inputMode="decimal" value={f.factory_price} onChange={(e) => set('factory_price', e.target.value)} placeholder="0" />
        </div>
        <div className="field">
          <label>العلبة</label>
          <select value={f.box_id} onChange={(e) => set('box_id', e.target.value)}>
            <option value="">بدون علبة</option>
            {boxes.map((b) => (
              <option key={b.id} value={b.id}>{b.name} · {b.price} ج.م</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>الكرتونة</label>
          <select value={f.carton_id} onChange={(e) => set('carton_id', e.target.value)}>
            <option value="">بدون كرتونة</option>
            {cartons.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {c.price} ج.م</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>حد التنبيه</label>
          <input inputMode="numeric" value={f.min_stock} onChange={(e) => set('min_stock', e.target.value)} placeholder="0" />
        </div>
        <div className="field">
          <label>سعر الجملة للقطعة</label>
          <input inputMode="decimal" value={f.wholesale_price} onChange={(e) => set('wholesale_price', e.target.value)} placeholder="مطلوب" />
        </div>
        <div className="field">
          <label>في المتجر</label>
          <select value={f.in_store ? '1' : '0'} onChange={(e) => set('in_store', e.target.value === '1')}>
            <option value="0">لأ</option>
            <option value="1">أيوه</option>
          </select>
        </div>
        <div className="field span">
          <div className="sub">
            التكلفة {cost !== null ? cost.toFixed(2) + ' ج.م' : 'مش معروفة'} 
            {margin !== null ? ` · الربح ${margin.toFixed(1)}%` : ''}
            {price > 0 && perCarton > 0 ? ` · الكرتونة ${(price * perCarton).toLocaleString('en-US')} ج.م` : ''}
          </div>
          {!costKnown ? (
            <div className="note warn">
              من غير العلبة والكرتونة التكلفة مش هتتحسب كاملة، والربح هيطلع على سعر المصنع بس.
            </div>
          ) : null}
        </div>
        <div className="span">
          <button className="btn primary" type="button" onClick={save} disabled={pending}>
            {pending ? 'بيتحفظ…' : 'حفظ الصنف'}
          </button>
        </div>
      </div>
    </Card>
  );
}
