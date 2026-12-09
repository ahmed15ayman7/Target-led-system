'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveParty } from '@/app/actions';
import { Card } from '@/components/ui';

type PartyDraft = {
  name: string;
  shop: string;
  area: string;
  address: string;
  landmark: string;
  phone: string;
  phone2: string;
  note: string;
  credit_allowed: boolean;
  credit_limit: string;
  credit_days: string;
};

const blank = (): PartyDraft => ({
  name: '', shop: '', area: '', address: '', landmark: '', phone: '', phone2: '', note: '',
  credit_allowed: false, credit_limit: '', credit_days: '',
});

/**
 * عميل جديد / تعديل عميل.
 * The customer list had no way in: a sale needs a customer row before it can be آجل,
 * and a new shop arrives by phone call, so the form lives here.
 */
export default function PartyForm({
  canCredit = true, party,
}: {
  /** Only owner and accountant may set credit terms (docs/03 permission matrix). */
  canCredit?: boolean;
  party?: { id: string } & PartyDraft;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [f, setF] = useState<PartyDraft>(party ?? blank());

  const set = (k: keyof PartyDraft, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  const save = () => {
    setError(null);
    setToast(null);
    if (!f.name.trim()) {
      setError('اكتب اسم العميل.');
      return;
    }
    start(async () => {
      const res = await saveParty({
        id: party?.id,
        type: 'customer',
        name: f.name.trim(),
        shop: f.shop.trim(),
        area: f.area.trim(),
        address: f.address.trim(),
        landmark: f.landmark.trim(),
        phone: f.phone.trim(),
        phone2: f.phone2.trim(),
        note: f.note.trim(),
        credit_allowed: canCredit ? f.credit_allowed : false,
        credit_limit: canCredit ? f.credit_limit : 0,
        credit_days: canCredit ? f.credit_days : 0,
      });
      if (!res.ok) {
        setError(res.error ?? 'حصلت مشكلة.');
        return;
      }
      setToast(party ? 'العميل اتحدث.' : 'العميل اتضاف.');
      if (!party) setF(blank());
      setOpen(false);
      router.refresh();
    });
  };

  if (!open) {
    return (
      <div className="actions">
        {toast ? <span className="pill ok">{toast}</span> : null}
        <button className="btn primary" type="button" onClick={() => { setToast(null); setOpen(true); }}>
          {party ? 'تعديل بيانات العميل' : 'عميل جديد'}
        </button>
      </div>
    );
  }

  return (
    <Card
      title={party ? 'تعديل عميل' : 'عميل جديد'}
      actions={<button className="btn sm ghost" type="button" onClick={() => setOpen(false)}>إغلاق</button>}
    >
      {error ? <div className="note bad">{error}</div> : null}
      <div className="form-row pad">
        <div className="field">
          <label>الاسم</label>
          <input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="اسم صاحب المحل" />
        </div>
        <div className="field">
          <label>المحل</label>
          <input value={f.shop} onChange={(e) => set('shop', e.target.value)} placeholder="اسم المحل" />
        </div>
        <div className="field">
          <label>المنطقة</label>
          <input value={f.area} onChange={(e) => set('area', e.target.value)} placeholder="القرية / المنطقة" />
        </div>
        <div className="field">
          <label>العنوان</label>
          <input value={f.address} onChange={(e) => set('address', e.target.value)} />
        </div>
        <div className="field">
          <label>علامة مميزة</label>
          <input value={f.landmark} onChange={(e) => set('landmark', e.target.value)} />
        </div>
        <div className="field">
          <label>الموبايل</label>
          <input inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01xxxxxxxxx" />
        </div>
        <div className="field">
          <label>موبايل تاني</label>
          <input inputMode="tel" value={f.phone2} onChange={(e) => set('phone2', e.target.value)} placeholder="اختياري" />
        </div>
        {canCredit ? (
          <>
            <div className="field">
              <label>آجل مسموح</label>
              <select value={f.credit_allowed ? '1' : '0'} onChange={(e) => set('credit_allowed', e.target.value === '1')}>
                <option value="0">كاش بس</option>
                <option value="1">آجل مسموح</option>
              </select>
            </div>
            <div className="field">
              <label>حد الآجل</label>
              <input inputMode="decimal" value={f.credit_limit} onChange={(e) => set('credit_limit', e.target.value)} placeholder="0 = بدون حد" />
            </div>
            <div className="field">
              <label>مدة السداد (يوم)</label>
              <input inputMode="numeric" value={f.credit_days} onChange={(e) => set('credit_days', e.target.value)} placeholder="15" />
            </div>
          </>
        ) : null}
        <div className="field span">
          <label>ملاحظة</label>
          <input value={f.note} onChange={(e) => set('note', e.target.value)} />
        </div>
        <div className="span">
          <button className="btn primary" type="button" onClick={save} disabled={pending}>
            {pending ? 'بيتحفظ…' : 'حفظ العميل'}
          </button>
        </div>
      </div>
    </Card>
  );
}
