'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveCashMove } from '@/app/actions';

export type CashMoveFormProps = { today: string };

/** فلوس المالك: رأس مال دخل الخزنة أو سحب شخصي خرج منها. بتتحرك في الخزنة وبس —
 *  مش مصروف ومش بتحسب في الربح، عشان تفرق عن فلوس البيع (0024). */
export default function CashMoveForm(props: CashMoveFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [date, setDate] = useState(props.today);
  const [kind, setKind] = useState<'capital_in' | 'withdrawal'>('capital_in');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  function save() {
    const next: Record<string, string> = {};
    const value = Number(amount);
    if (!date) next.date = 'اختار التاريخ.';
    if (!Number.isFinite(value) || value <= 0) next.amount = 'اكتب مبلغ أكبر من صفر.';
    setErrors(next);
    if (Object.keys(next).length) return;

    start(async () => {
      const res = await saveCashMove({ date, kind, amount: value, note: note.trim() || null });
      if (!res.ok) return setErrors({ form: res.error ?? 'الحركة ماتسجلتش.' });
      setAmount('');
      setNote('');
      router.refresh();
    });
  }

  return (
    <div>
      {errors.form ? <div className="note bad">{errors.form}</div> : null}
      <div className="form-row">
        <div className="field">
          <label>التاريخ</label>
          <input lang="en-GB" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
          {errors.date ? <div className="sub" style={{ color: '#b42318' }}>{errors.date}</div> : null}
        </div>
        <div className="field">
          <label>النوع</label>
          <select value={kind} onChange={(ev) => setKind(ev.target.value as 'capital_in' | 'withdrawal')}>
            <option value="capital_in">رأس مال دخل الخزنة</option>
            <option value="withdrawal">سحب شخصي من الخزنة</option>
          </select>
        </div>
        <div className="field">
          <label>المبلغ</label>
          <input inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} />
          {errors.amount ? <div className="sub" style={{ color: '#b42318' }}>{errors.amount}</div> : null}
        </div>
        <div className="field span">
          <label>ملاحظة</label>
          <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="اختياري" />
        </div>
        <div className="span">
          <button className="btn primary" type="button" onClick={save} disabled={pending}>
            {pending ? 'بيسجل…' : 'تسجيل الحركة'}
          </button>
        </div>
      </div>
    </div>
  );
}
