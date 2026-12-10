'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveTransfer, saveVanDay } from '@/app/actions';
import { num } from '@/lib/format';
import type { Product, Van, VanDay } from '@/lib/types';

type Line = { key: string; product_id: string; qty: string };
let seq = 0;
const newLine = (): Line => ({ key: 'l' + ++seq, product_id: '', qty: '' });

export default function VanForms({
  vans, products, mainStock, today, days, mode = 'all',
}: {
  vans: Van[];
  products: Product[];
  mainStock: Record<string, number>;
  today: string;
  days: VanDay[];
  /** Drivers close their own day but do not load the van (docs/03 permission matrix). */
  mode?: 'all' | 'day';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // load form
  // One van in the list means there is nothing to choose (a driver's own van).
  const only = vans.length === 1 ? vans[0].id : '';
  const [loadVan, setLoadVan] = useState(only);
  const [loadDate, setLoadDate] = useState(today);
  const [lines, setLines] = useState<Line[]>([newLine()]);

  // day close form
  const [closeVan, setCloseVan] = useState(only);
  const [closeDate, setCloseDate] = useState(today);
  const existing = days.find((d) => d.van_id === closeVan && d.date === closeDate);
  const [odoStart, setOdoStart] = useState('');
  const [odoEnd, setOdoEnd] = useState('');
  const [cash, setCash] = useState('');
  const [note, setNote] = useState('');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, message: string) => {
    setError(null);
    setToast(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? 'حصلت مشكلة.');
      else {
        setToast(message);
        router.refresh();
      }
    });
  };

  const saveLoad = () => {
    if (!loadVan) {
      setError('اختار العربية.');
      return;
    }
    const payload = {
      date: loadDate,
      from_van_id: null,
      to_van_id: loadVan,
      note: 'تحميل من المخزن',
      lines: lines
        .filter((l) => l.product_id && num(l.qty) > 0)
        .map((l) => ({
          product_id: l.product_id,
          name: products.find((p) => p.id === l.product_id)?.name ?? '—',
          qty: num(l.qty),
        })),
    };
    if (payload.lines.length === 0) {
      setError('ضيف صنف وكمية.');
      return;
    }
    run(() => saveTransfer(payload), 'العربية اتحمّلت.');
  };

  const saveDay = () => {
    if (!closeVan) {
      setError('اختار العربية.');
      return;
    }
    run(
      () =>
        saveVanDay({
          van_id: closeVan,
          date: closeDate,
          odo_start: num(odoStart),
          odo_end: num(odoEnd),
          cash_handed: num(cash),
          note,
        }),
      'يوم العربية اتسجل.',
    );
  };

  const fillFromExisting = (vanId: string) => {
    setCloseVan(vanId);
    const d = days.find((x) => x.van_id === vanId && x.date === closeDate);
    setOdoStart(d?.odo_start != null ? String(d.odo_start) : '');
    setOdoEnd(d?.odo_end != null ? String(d.odo_end) : '');
    setCash(d?.cash_handed != null ? String(d.cash_handed) : '');
    setNote(d?.note ?? '');
  };

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <div className={mode === 'day' ? '' : 'grid g2'}>
        {mode === 'day' ? null : (
        <section className="card">
          <header>
            <h3>تحميل عربية من المخزن</h3>
          </header>
          <div className="pad form-row">
            <div className="field">
              <label>العربية</label>
              <select value={loadVan} onChange={(e) => setLoadVan(e.target.value)}>
                <option value="">اختار</option>
                {vans.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>التاريخ</label>
              <input lang="en-GB" type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} />
            </div>
          </div>
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th className="n">في المخزن</th>
                  <th className="n">الكمية</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key}>
                    <td>
                      <select
                        value={l.product_id}
                        onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, product_id: e.target.value } : x)))}
                        style={{ minWidth: 200 }}
                      >
                        <option value="">اختار صنف</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="n">{mainStock[l.product_id] ?? 0}</td>
                    <td className="n">
                      <input
                        value={l.qty}
                        inputMode="decimal"
                        style={{ width: 90 }}
                        onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: e.target.value } : x)))}
                      />
                    </td>
                    <td>
                      <button className="btn sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))}>
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pad actions">
            <button className="btn sm" onClick={() => setLines((ls) => [...ls, newLine()])}>+ سطر</button>
            <button className="btn primary" onClick={saveLoad} disabled={pending}>
              {pending ? '...' : 'تحميل'}
            </button>
          </div>
        </section>
        )}

        <section className="card">
          <header>
            <h3>تقفيل يوم العربية</h3>
          </header>
          <div className="pad form-row">
            <div className="field">
              <label>العربية</label>
              <select value={closeVan} onChange={(e) => fillFromExisting(e.target.value)}>
                <option value="">اختار</option>
                {vans.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>التاريخ</label>
              <input
                lang="en-GB" type="date"
                value={closeDate}
                onChange={(e) => {
                  setCloseDate(e.target.value);
                  const d = days.find((x) => x.van_id === closeVan && x.date === e.target.value);
                  setOdoStart(d?.odo_start != null ? String(d.odo_start) : '');
                  setOdoEnd(d?.odo_end != null ? String(d.odo_end) : '');
                  setCash(d?.cash_handed != null ? String(d.cash_handed) : '');
                  setNote(d?.note ?? '');
                }}
              />
            </div>
            <div className="field">
              <label>عداد البداية</label>
              <input value={odoStart} onChange={(e) => setOdoStart(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field">
              <label>عداد النهاية</label>
              <input value={odoEnd} onChange={(e) => setOdoEnd(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field">
              <label>الكاش المتسلّم</label>
              <input value={cash} onChange={(e) => setCash(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field span">
              <label>ملاحظة</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="span">
              <button className="btn primary" onClick={saveDay} disabled={pending}>
                {pending ? '...' : 'حفظ تقفيل اليوم'}
              </button>
              {existing ? <span className="sub" style={{ marginInlineStart: 10 }}>مسجل قبل كده — الحفظ بيعدّل</span> : null}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
