'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveCashOpening } from '@/app/actions';
import { dmy, money } from '@/lib/format';

export type CashOpeningEditorProps = {
  /** the recorded opening, if any */
  opening: { id: string; date: string; amount: number; note: string | null } | null;
  /** last change recorded on the opening, already formatted for display */
  lastEdit?: string | null;
  today: string;
};

/** رصيد الخزنة الافتتاحي: التاريخ اللي الحساب بيبدأ منه والمبلغ اللي كان في الدرج.
 *  بيتحدد من المالك، وبيتعدل في مكانه، وكل تعديل بيتسجل في cash_opening_edits (0024). */
export default function CashOpeningEditor(props: CashOpeningEditorProps) {
  const router = useRouter();
  const o = props.opening;
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [date, setDate] = useState(o?.date ?? props.today);
  const [amount, setAmount] = useState(o ? String(o.amount) : '');
  const [note, setNote] = useState(o?.note ?? '');
  const [reason, setReason] = useState('');

  function save() {
    const next: Record<string, string> = {};
    const value = Number(amount);
    if (!date) next.date = 'اختار التاريخ اللي الحساب يبدأ منه.';
    if (amount.trim() === '' || !Number.isFinite(value) || value < 0) next.amount = 'اكتب المبلغ اللي كان في الخزنة (صفر لو فاضية).';
    setErrors(next);
    if (Object.keys(next).length) return;

    start(async () => {
      const res = await saveCashOpening({
        id: o?.id,
        date,
        amount: value,
        note: note.trim() || null,
        reason: reason.trim() || null,
      });
      if (!res.ok) return setErrors({ form: res.error ?? 'الرصيد الافتتاحي ماتسجلش.' });
      setReason('');
      router.refresh();
    });
  }

  return (
    <div>
      {o ? (
        <div className="sub" style={{ marginBottom: 8 }}>
          المسجل دلوقتي: <b>{money(o.amount)}</b> بتاريخ <b>{dmy(o.date)}</b> — الحركات اللي قبله مش بتتحسب، والرصيد بيكمل من هنا.
        </div>
      ) : (
        <div className="note warn" style={{ marginBottom: 8 }}>
          مفيش رصيد افتتاحي متسجل، فالخزنة بتعرض حركة بس (داخل ناقص خارج) ومش اللي في الدرج فعلاً. سجّل التاريخ والمبلغ اللي كان في الخزنة وقتها.
        </div>
      )}

      <div className="note warn" style={{ marginBottom: 8 }}>
        عدّيت الدرج آخر يوم؟ سجّل الرصيد بتاريخ <b>اليوم اللي بعده</b>. الشاشة بتجمع كل حركة تاريخها من تاريخ
        الرصيد وطالع، فلو سجلت الرصيد بتاريخ نفس اليوم اللي عدّيت فيه، حركات اليوم ده هتتضاف فوق الرصيد ويتضاعف.
      </div>

      {errors.form ? <div className="note bad">{errors.form}</div> : null}

      <div className="form-row">
        <div className="field">
          <label>التاريخ</label>
          <input lang="en-GB" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
          {errors.date ? <div className="sub" style={{ color: '#b42318' }}>{errors.date}</div> : null}
        </div>
        <div className="field">
          <label>المبلغ في الخزنة</label>
          <input inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} placeholder="مثال: 25000" />
          {errors.amount ? <div className="sub" style={{ color: '#b42318' }}>{errors.amount}</div> : null}
        </div>
        <div className="field span">
          <label>ملاحظة</label>
          <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="مثال: جرد الدرج صباح 1/12" />
        </div>
        {o ? (
          <div className="field span">
            <label>سبب التعديل</label>
            <input value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="مثال: المبلغ اتحسب ناقص" />
          </div>
        ) : null}
        <div className="span">
          <button className="btn primary" type="button" onClick={save} disabled={pending}>
            {pending ? 'بيحفظ…' : o ? 'حفظ التعديل' : 'حفظ الرصيد الافتتاحي'}
          </button>
        </div>
      </div>

      {props.lastEdit ? <div className="sub" style={{ marginTop: 8 }}>{props.lastEdit}</div> : null}
    </div>
  );
}
