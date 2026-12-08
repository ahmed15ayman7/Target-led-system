'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveQuote } from '@/app/actions';
import { money, num, r2 } from '@/lib/format';
import type { Party, Product } from '@/lib/types';

type Line = { key: string; product_id: string; price: string; qty: string };
let seq = 0;
const newLine = (): Line => ({ key: 'l' + ++seq, product_id: '', price: '', qty: '' });

export default function QuoteEditor({
  products, parties, today, canPrice,
}: { products: Product[]; parties: Party[]; today: string; canPrice: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [partyId, setPartyId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(today);
  const [validDays, setValidDays] = useState('15');
  const [withQty, setWithQty] = useState(false);
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);

  const priceOf = (l: Line) => num(l.price);
  const lineTotal = (l: Line) => r2(priceOf(l) * (withQty ? num(l.qty) || 1 : 1));
  const subtotal = useMemo(() => r2(lines.reduce((s, l) => s + lineTotal(l), 0)), [lines, withQty]);
  const total = r2(Math.max(0, subtotal - num(discount)));

  const patch = (key: string, field: keyof Line, value: string) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [field]: value } : l)));

  const choose = (key: string, productId: string) => {
    const p = products.find((x) => x.id === productId);
    setLines((ls) =>
      ls.map((l) => (l.key === key ? { ...l, product_id: productId, price: l.price || String(p?.wholesale_price ?? '') } : l)),
    );
  };

  function save() {
    setError(null);
    setToast(null);
    const party = parties.find((p) => p.id === partyId);
    const clean = lines
      .filter((l) => l.product_id && num(l.price) >= 0 && (!withQty || num(l.qty) > 0))
      .map((l) => {
        const p = products.find((x) => x.id === l.product_id);
        return {
          product_id: l.product_id,
          name: p?.name ?? '—',
          price: num(l.price),
          qty: withQty ? num(l.qty) : null,
          total: lineTotal(l),
        };
      });
    if (!party && !name.trim()) {
      setError('اختار عميل أو اكتب اسم.');
      return;
    }
    if (clean.length === 0) {
      setError('ضيف صنف واحد على الأقل.');
      return;
    }
    start(async () => {
      const res = await saveQuote({
        date,
        valid_days: num(validDays) || 15,
        party_id: party?.id ?? null,
        customer: { name: party?.name ?? name, phone: party?.phone ?? phone, area: party?.area ?? null },
        lines: clean,
        with_qty: withQty,
        discount: num(discount),
        note,
        total,
      });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ البيان.');
        return;
      }
      setToast('البيان اتحفظ.');
      setLines([newLine()]);
      setNote('');
      setDiscount('');
      router.refresh();
    });
  }

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <div className="pad form-row">
        <div className="field">
          <label>العميل</label>
          <select
            value={partyId}
            onChange={(e) => {
              setPartyId(e.target.value);
              const p = parties.find((x) => x.id === e.target.value);
              setName(p?.name ?? '');
              setPhone(p?.phone ?? '');
            }}
          >
            <option value="">عميل جديد / بدون تسجيل</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        {partyId ? null : (
          <>
            <div className="field">
              <label>اسم العميل</label>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>الموبايل</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" />
            </div>
          </>
        )}
        <div className="field">
          <label>التاريخ</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label>صالح لمدة (يوم)</label>
          <input value={validDays} onChange={(e) => setValidDays(e.target.value)} inputMode="numeric" style={{ width: 90 }} />
        </div>
        <div className="field">
          <label>خصم</label>
          <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" style={{ width: 90 }} />
        </div>
        <div className="field">
          <label>كميات؟</label>
          <select value={withQty ? '1' : '0'} onChange={(e) => setWithQty(e.target.value === '1')}>
            <option value="0">بدون كميات</option>
            <option value="1">بالكميات</option>
          </select>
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
              <th>الصنف</th>
              {withQty ? <th className="n">الكمية</th> : null}
              <th className="n">السعر</th>
              <th className="n">الإجمالي</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key}>
                <td>
                  <select value={l.product_id} onChange={(e) => choose(l.key, e.target.value)} style={{ minWidth: 220 }}>
                    <option value="">اختار صنف</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                    ))}
                  </select>
                </td>
                {withQty ? (
                  <td className="n">
                    <input value={l.qty} onChange={(e) => patch(l.key, 'qty', e.target.value)} inputMode="decimal" style={{ width: 80 }} />
                  </td>
                ) : null}
                <td className="n">
                  <input
                    value={l.price}
                    onChange={(e) => patch(l.key, 'price', e.target.value)}
                    inputMode="decimal"
                    style={{ width: 90 }}
                    disabled={!canPrice}
                  />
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
              <td colSpan={withQty ? 3 : 2}>الإجمالي بعد الخصم</td>
              <td className="n">{money(total)}</td>
              <td>
                <button className="btn sm" onClick={() => setLines((ls) => [...ls, newLine()])}>+ سطر</button>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="pad actions">
        <button className="btn primary" onClick={save} disabled={pending}>
          {pending ? '...' : 'حفظ البيان'}
        </button>
        <span className="sub">الترقيم Q-0001 تلقائي. البيان مش فاتورة ومش بيحرّك مخزون.</span>
      </div>
    </>
  );
}
