'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savePayment } from '@/app/actions';
import { dmy, money, r2 } from '@/lib/format';
import type { Payment } from '@/lib/types';

const METHODS = ['كاش', 'شيك', 'إنستاباي', 'فودافون كاش', 'تحويل بنكي'];

export type PaymentEditorProps = {
  payment: Payment;
  /** the invoice's total, so an edit that pushes the paid amount over it says so plainly */
  invoiceTotal: number;
  /** what the invoice's other payments add up to, so this edit's effect on the total is visible */
  otherPaid: number;
  /** last recorded change on this payment, already formatted for display */
  lastEdit?: string | null;
};

/** Edit one recorded payment in place. The row keeps its id, its invoice and its
 *  customer: only the amount, date, method, note and reference change, and the
 *  database writes the before/after to payment_edits (0023). */
export default function PaymentEditor(props: PaymentEditorProps) {
  const router = useRouter();
  const p = props.payment;
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);

  const [date, setDate] = useState(p.date);
  const [amount, setAmount] = useState(String(p.amount));
  const [method, setMethod] = useState(p.method);
  const [note, setNote] = useState(p.note ?? '');
  const [reference, setReference] = useState(p.reference ?? '');
  const [reason, setReason] = useState('');

  const value = Number(amount);
  const newPaid = r2(props.otherPaid + (Number.isFinite(value) ? value : 0));
  const above = r2(newPaid - props.invoiceTotal);
  const methods = METHODS.includes(p.method) ? METHODS : [p.method, ...METHODS];

  function reset() {
    setErrors({});
    setOver(false);
    setReason('');
  }

  function save() {
    const next: Record<string, string> = {};
    if (!date) next.date = 'اختار تاريخ الدفعة.';
    if (!Number.isFinite(value) || value <= 0) next.amount = 'اكتب مبلغ أكبر من صفر.';
    if (!method.trim()) next.method = 'اختار طريقة الدفع.';
    setErrors(next);
    if (Object.keys(next).length) return;

    // an edit that takes the invoice above its total is allowed, but never silently
    if (above > 0.005 && !over) {
      setOver(true);
      return;
    }

    start(async () => {
      const res = await savePayment({
        id: p.id,
        party_id: p.party_id,
        date,
        amount: value,
        method,
        van_id: p.van_id,
        invoice_id: p.invoice_id,
        note: note.trim() || null,
        reference: reference.trim() || null,
        reason: reason.trim() || null,
      });
      if (!res.ok) return setErrors({ form: res.error ?? 'التعديل ماتسجّلش.' });
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button className="btn sm ghost no-print" type="button" onClick={() => setOpen(true)}>
        تعديل
      </button>
    );
  }

  return (
    <div className="overlay no-print" onClick={(ev) => ev.target === ev.currentTarget && !pending && setOpen(false)}>
      <div className="sheet">
        <header>
          <h3>تعديل دفعة</h3>
          <button className="btn sm x" type="button" onClick={() => setOpen(false)} disabled={pending}>
            إغلاق
          </button>
        </header>
        <div className="sheet-body">
          {errors.form ? <div className="note bad">{errors.form}</div> : null}
          <div className="sub" style={{ marginBottom: 8 }}>
            الدفعة على فاتورة مسجلة بتاريخ {dmy(p.date)} بمبلغ {money(Number(p.amount))} — بتتعدّل في مكانها ومش بتتمسح،
            والتعديل بيتسجل بأسامي اللي عدّل والقيمة القديمة والجديدة.
          </div>

          <div className="form-row">
            <div className="field">
              <label>التاريخ</label>
              <input lang="en-GB" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
              {errors.date ? <div className="sub" style={{ color: '#b42318' }}>{errors.date}</div> : null}
            </div>
            <div className="field">
              <label>المبلغ</label>
              <input inputMode="decimal" value={amount} onChange={(ev) => { setAmount(ev.target.value); setOver(false); }} />
              {errors.amount ? <div className="sub" style={{ color: '#b42318' }}>{errors.amount}</div> : null}
            </div>
            <div className="field">
              <label>طريقة الدفع</label>
              <select value={method} onChange={(ev) => setMethod(ev.target.value)}>
                {methods.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              {errors.method ? <div className="sub" style={{ color: '#b42318' }}>{errors.method}</div> : null}
            </div>
            <div className="field">
              <label>{method === 'شيك' ? 'رقم الشيك' : 'المرجع'}</label>
              <input value={reference} onChange={(ev) => setReference(ev.target.value)} placeholder="اختياري" />
            </div>
            <div className="field span">
              <label>ملاحظة</label>
              <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="اختياري" />
            </div>
            <div className="field span">
              <label>سبب التعديل</label>
              <input value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="مثال: اتحسبت غلط" />
            </div>
          </div>

          {above > 0.005 ? (
            <div className="note warn">
              بعد التعديل المدفوع على الفاتورة هيبقى {money(newPaid)} — أكبر من إجماليها {money(props.invoiceTotal)} بـ{' '}
              {money(above)}. لو ده صح دوس «متأكد، احفظ»؛ لو مش صح ظبّط المبلغ.
            </div>
          ) : null}

          {props.lastEdit ? <div className="sub">{props.lastEdit}</div> : null}
        </div>
        <div className="sheet-foot">
          <button className="btn primary" type="button" onClick={save} disabled={pending}>
            {pending ? 'بيحفظ…' : over && above > 0.005 ? 'متأكد، احفظ' : 'حفظ التعديل'}
          </button>
          <button className="btn" type="button" onClick={() => setOpen(false)} disabled={pending}>
            إلغاء
          </button>
          <span className="grow" />
          <span className="sub">{money(Number.isFinite(value) ? value : 0)}</span>
        </div>
      </div>
    </div>
  );
}
