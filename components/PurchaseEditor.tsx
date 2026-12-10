'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savePurchase } from '@/app/actions';
import { money, num, r2 } from '@/lib/format';
import type { Packaging, Party, Product } from '@/lib/types';

type Kind = 'factory' | 'pack';
type Line = { key: string; ref: string; cartons: string; qty: string; price: string };

let seq = 0;
const newLine = (): Line => ({ key: 'l' + ++seq, ref: '', cartons: '', qty: '', price: '' });

export default function PurchaseEditor({
  parties, products, packaging, today,
}: { parties: Party[]; products: Product[]; packaging: Packaging[]; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('factory');
  const [partyId, setPartyId] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);

  const supplierOptions = useMemo(
    () => parties.filter((p) => (kind === 'factory' ? p.type === 'factory' : p.type === 'supplier')),
    [parties, kind],
  );

  const patch = (key: string, field: keyof Line, value: string) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [field]: value } : l)));

  /** Choosing an item fills its name and the factory price, so the operator only
   *  corrects what the invoice actually says. */
  const choose = (key: string, ref: string) => {
    const price =
      kind === 'factory'
        ? String(products.find((p) => p.id === ref)?.factory_price ?? '')
        : String(packaging.find((k) => k.id === ref)?.price ?? '');
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ref, price: l.price || price } : l)));
  };

  const lineTotal = (l: Line) => r2(num(l.qty) * num(l.price));
  const total = r2(lines.reduce((s, l) => s + lineTotal(l), 0));

  function save() {
    setError(null);
    const payload = {
      type: kind,
      party_id: partyId,
      date,
      note,
      lines: lines
        .filter((l) => l.ref && num(l.qty) > 0)
        .map((l) => {
          const product = kind === 'factory' ? products.find((p) => p.id === l.ref) : null;
          const pack = kind === 'pack' ? packaging.find((k) => k.id === l.ref) : null;
          return {
            product_id: product?.id ?? null,
            packaging_id: pack?.id ?? null,
            name: product?.name ?? pack?.name ?? '—',
            cartons: num(l.cartons),
            qty: num(l.qty),
            price: num(l.price),
            total: lineTotal(l),
          };
        }),
    };
    if (!partyId) {
      setError('اختار المورد.');
      return;
    }
    if (payload.lines.length === 0) {
      setError('ضيف سطر واحد على الأقل بكمية.');
      return;
    }
    start(async () => {
      const res = await savePurchase(payload);
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ الفاتورة.');
        return;
      }
      setOpen(false);
      setLines([newLine()]);
      setNote('');
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="actions">
        <button className="btn primary" onClick={() => setOpen(true)}>
          فاتورة مصنع / تغليف جديدة
        </button>
      </div>
    );
  }

  return (
    <section className="card">
      <header>
        <h3>فاتورة شراء جديدة</h3>
        <div className="actions">
          <button className="btn sm" onClick={() => setOpen(false)} disabled={pending}>
            إلغاء
          </button>
          <button className="btn sm primary" onClick={save} disabled={pending}>
            {pending ? '...' : 'حفظ'}
          </button>
        </div>
      </header>

      {error ? <div className="alert bad">{error}</div> : null}

      <div className="pad form-row">
        <div className="field">
          <label>النوع</label>
          <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setPartyId(''); }}>
            <option value="factory">بضاعة من المصنع</option>
            <option value="pack">تغليف (علب وكراتين)</option>
          </select>
        </div>
        <div className="field">
          <label>المورد</label>
          <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
            <option value="">اختار</option>
            {supplierOptions.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>التاريخ</label>
          <input lang="en-GB" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field span">
          <label>ملاحظة</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>

      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>{kind === 'factory' ? 'الصنف' : 'الخامة'}</th>
              <th className="n">كراتين</th>
              <th className="n">الكمية</th>
              <th className="n">السعر</th>
              <th className="n">الإجمالي</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key}>
                <td>
                  <select value={l.ref} onChange={(e) => choose(l.key, e.target.value)} style={{ minWidth: 200 }}>
                    <option value="">اختار</option>
                    {(kind === 'factory' ? products : packaging).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.code} · {o.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="n">
                  <input value={l.cartons} onChange={(e) => patch(l.key, 'cartons', e.target.value)} inputMode="decimal" style={{ width: 70 }} />
                </td>
                <td className="n">
                  <input value={l.qty} onChange={(e) => patch(l.key, 'qty', e.target.value)} inputMode="decimal" style={{ width: 80 }} />
                </td>
                <td className="n">
                  <input value={l.price} onChange={(e) => patch(l.key, 'price', e.target.value)} inputMode="decimal" style={{ width: 90 }} />
                </td>
                <td className="n">{money(lineTotal(l))}</td>
                <td>
                  <button className="btn sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))}>
                    حذف
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>الإجمالي</td>
              <td className="n">{money(total)}</td>
              <td>
                <button className="btn sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
                  + سطر
                </button>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="pad sub">
        الفاتورة بتتحفظ كـ«مستلمة» وبتدخل المخزون. لو البضاعة ما وصلتش بالكامل، سجّلها وبعدين ظبّط كميات الاستلام.
      </div>
    </section>
  );
}
