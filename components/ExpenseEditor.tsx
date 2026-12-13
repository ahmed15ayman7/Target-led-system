'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cancelExpense, restoreExpense, saveExpense } from '@/app/actions';
import { money } from '@/lib/format';
import type { Expense, Van } from '@/lib/types';

const CATEGORIES = [
  'بنزين وسولار', 'صيانة العربية', 'أكل ومشروبات', 'يوميات ومرتبات', 'نقل وشحن',
  'كارتة ومواقف', 'إيجار ومرافق', 'مصاريف شخصيه', 'مصاريف سواق', 'نثريات', 'أخرى',
];

export type ExpenseEditorProps = {
  expense: Expense;
  vans: Van[];
  /** last change recorded for this expense, already formatted for display */
  lastEdit?: string | null;
  /** only the office may cancel or restore an expense */
  canCancel?: boolean;
};

/** Edit, cancel or restore one expense. Mirrors the invoice edit sheet: the row is
 *  never destroyed, a cancel marks it cancelled and the audit trail keeps both
 *  versions. */
export default function ExpenseEditor(props: ExpenseEditorProps) {
  const router = useRouter();
  const e = props.expense;
  const cancelled = Boolean(e.cancelled_at);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState(e.date);
  const [category, setCategory] = useState(e.category);
  const [amount, setAmount] = useState(String(e.amount));
  const [vanId, setVanId] = useState(e.van_id ?? '');
  const [note, setNote] = useState(e.note ?? '');
  const [sureCancel, setSureCancel] = useState(false);
  const [reason, setReason] = useState('');

  function save() {
    setError(null);
    const value = Number(amount);
    if (!category.trim()) return setError('اكتب البند.');
    if (!Number.isFinite(value) || value <= 0) return setError('اكتب مبلغ أكبر من صفر.');
    start(async () => {
      const res = await saveExpense({
        id: e.id,
        date,
        category: category.trim(),
        amount: value,
        van_id: vanId || null,
        note: note.trim() || null,
      });
      if (!res.ok) return setError(res.error ?? 'التعديل ماتسجّلش.');
      setOpen(false);
      router.refresh();
    });
  }

  function cancel() {
    setError(null);
    start(async () => {
      const res = await cancelExpense(e.id, reason.trim() || null);
      if (!res.ok) return setError(res.error ?? 'الإلغاء ماتسجّلش.');
      setOpen(false);
      setSureCancel(false);
      setReason('');
      router.refresh();
    });
  }

  function restore() {
    setError(null);
    start(async () => {
      const res = await restoreExpense(e.id);
      if (!res.ok) return setError(res.error ?? 'الرجوع ماتسجّلش.');
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button className="btn sm ghost" type="button" onClick={() => setOpen(true)}>
        تعديل
      </button>
    );
  }

  return (
    <div className="overlay" onClick={(ev) => ev.target === ev.currentTarget && !pending && setOpen(false)}>
      <div className="sheet">
        <header>
          <h3>تعديل مصروف</h3>
          <button className="btn sm x" type="button" onClick={() => setOpen(false)} disabled={pending}>
            إغلاق
          </button>
        </header>
        <div className="sheet-body">
          {error ? <div className="note bad">{error}</div> : null}
          {cancelled ? (
            <div className="note warn">
              المصروف ده ملغى ومش داخل في إجمالي الشهر. ترجّعه الأول لو عايز تعدّله.
              {e.cancel_reason ? <div className="sub">سبب الإلغاء: {e.cancel_reason}</div> : null}
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label>التاريخ</label>
              <input lang="en-GB" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} disabled={cancelled} />
            </div>
            <div className="field">
              <label>البند</label>
              <input
                list={`exp-cats-${e.id}`}
                value={category}
                onChange={(ev) => setCategory(ev.target.value)}
                disabled={cancelled}
              />
              <datalist id={`exp-cats-${e.id}`}>
                {CATEGORIES.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div className="field">
              <label>المبلغ</label>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
                disabled={cancelled}
              />
            </div>
            <div className="field">
              <label>على العربية</label>
              <select value={vanId} onChange={(ev) => setVanId(ev.target.value)} disabled={cancelled}>
                <option value="">عام (مش على عربية)</option>
                {props.vans.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field span">
              <label>ملاحظة</label>
              <input value={note} onChange={(ev) => setNote(ev.target.value)} disabled={cancelled} />
            </div>
          </div>

          {props.lastEdit ? <div className="sub">{props.lastEdit}</div> : null}

          {!cancelled && props.canCancel ? (
            <div className="note">
              {sureCancel ? (
                <div className="form-row">
                  <div className="field span">
                    <label>سبب الإلغاء (اختياري)</label>
                    <input value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="مثال: اتدفع مرتين" />
                  </div>
                  <div className="span">
                    <button className="btn sm" type="button" onClick={() => setSureCancel(false)} disabled={pending}>
                      تراجع
                    </button>{' '}
                    <button className="btn sm primary" type="button" onClick={cancel} disabled={pending}>
                      {pending ? 'بيلغي…' : 'متأكد، الغي المصروف'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <span>المصروف مش بيتمسح خلاص — بيتحفظ وميتحسبش في إجمالي الشهر.</span>{' '}
                  <button className="btn sm" type="button" onClick={() => setSureCancel(true)} disabled={pending}>
                    إلغاء المصروف
                  </button>
                </>
              )}
            </div>
          ) : null}
        </div>
        <div className="sheet-foot">
          {cancelled ? (
            props.canCancel ? (
              <button className="btn primary" type="button" onClick={restore} disabled={pending}>
                {pending ? 'بيرجّع…' : 'رجّع المصروف'}
              </button>
            ) : null
          ) : (
            <button className="btn primary" type="button" onClick={save} disabled={pending}>
              {pending ? 'بيحفظ…' : 'حفظ التعديل'}
            </button>
          )}
          <button className="btn" type="button" onClick={() => setOpen(false)} disabled={pending}>
            إلغاء
          </button>
          <span className="grow" />
          <span className="sub">{money(Number(amount) || 0)}</span>
        </div>
      </div>
    </div>
  );
}
