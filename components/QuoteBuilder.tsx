'use client';

import { useEffect, useRef, useState } from 'react';
import { deleteQuote, saveCompany, saveQuote } from '@/app/actions';
import { fmt, fmt0, money, num } from '@/lib/format';
import { GROUPS, quoteDoc, quoteTotals, type SheetCompany, type SheetLine, type SheetQuote } from '@/lib/quote-sheet';
import type { Party, Product } from '@/lib/types';
import { Card, Empty, Pill } from '@/components/ui';

export type SavedQuote = {
  id: string;
  no: string;
  date: string;
  valid_days: number;
  customer: { name?: string; phone?: string; area?: string } | null;
  lines: SheetLine[] | null;
  with_qty: boolean;
  discount: number;
  total: number;
  note: string | null;
  printed_at: string | null;
};

const clock = () => {
  const d = new Date();
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
};

/**
 * بيان أسعار — the customer price statement, built to design/prototype/admin.html.
 *
 * He picks the customer (or types a new one), the products are all ticked and priced from
 * the wholesale list, and he can override any piece price. The carton price follows the
 * piece price. Everything he types is saved in the background; معاينة وطباعة shows the
 * statement exactly as it prints (A4) and prints it.
 */
export default function QuoteBuilder({
  products,
  parties,
  company,
  today,
  saved,
  canPrice,
}: {
  products: Product[];
  parties: Party[];
  company: SheetCompany;
  today: string;
  saved: SavedQuote[];
  canPrice: boolean;
}) {
  const [partyId, setPartyId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [date, setDate] = useState(today);
  const [valid, setValid] = useState('10');
  const [note, setNote] = useState('');
  const [discount, setDiscount] = useState('');
  const [withQty, setWithQty] = useState(false);
  const [group, setGroup] = useState('all');
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [price, setPrice] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, string>>({});

  const [id, setId] = useState<string | null>(null);
  const [no, setNo] = useState<string | null>(null);
  const [rows, setRows] = useState<SavedQuote[]>(saved);
  const [co, setCo] = useState<SheetCompany>(company);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewNo, setPreviewNo] = useState<string | null>(null);

  const lastSig = useRef('');
  const skip = useRef(true);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const coTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coSig = useRef('');

  const active = products.filter((p) => p.active !== false);
  const groups = ['all', ...Object.keys(GROUPS).filter((g) => active.some((p) => (p.group || 'other') === g))];
  const list = group === 'all' ? active : active.filter((p) => (p.group || 'other') === group);

  const isSel = (p: Product) => sel[p.id] ?? Number(p.wholesale_price) > 0;
  const priceOf = (p: Product) => price[p.id] ?? (Number(p.wholesale_price) ? String(p.wholesale_price) : '');

  const lines: SheetLine[] = active
    .filter(isSel)
    .map((p) => ({
      product_id: p.id,
      code: p.code,
      name: p.name,
      group: p.group || 'other',
      perCarton: Number(p.per_carton) || 1,
      price: num(priceOf(p)),
      cartons: withQty ? num(qty[p.id] ?? '') : 0,
    }))
    .filter((l) => Number(l.price) > 0);

  const disc = num(discount);
  const totals = quoteTotals({ lines, discount: disc } as SheetQuote);

  const body = {
    date,
    valid_days: num(valid, 10),
    party_id: partyId || null,
    customer: { name: name.trim(), phone: phone.trim(), area: area.trim() },
    lines,
    with_qty: withQty,
    discount: disc,
    note: note.trim(),
    total: totals.net,
  };
  const sig = JSON.stringify(body);

  // The untouched screen is not a statement: opening the page must not take a Q number.
  const pristineSig = JSON.stringify({
    date: today,
    valid_days: 10,
    party_id: null,
    customer: { name: '', phone: '', area: '' },
    lines: active
      .filter((p) => Number(p.wholesale_price) > 0)
      .map((p) => ({
        product_id: p.id,
        code: p.code,
        name: p.name,
        group: p.group || 'other',
        perCarton: Number(p.per_carton) || 1,
        price: Number(p.wholesale_price),
        cartons: 0,
      })),
    with_qty: false,
    discount: 0,
    note: '',
    total: 0,
  });

  const mergeRow = (row: SavedQuote) =>
    setRows((rs) => {
      const i = rs.findIndex((r) => r.id === row.id);
      return i >= 0 ? rs.map((r) => (r.id === row.id ? row : r)) : [row, ...rs];
    });

  const rowFor = (qid: string, qno: string, printed: boolean): SavedQuote => ({
    id: qid,
    no: qno,
    date,
    valid_days: num(valid, 10),
    customer: body.customer,
    lines,
    with_qty: withQty,
    discount: disc,
    total: totals.net,
    note: note.trim() || null,
    printed_at: printed ? new Date().toISOString() : null,
  });

  // Saves in the background a moment after he stops typing. Nothing here disables an
  // input, moves focus or shows a loader.
  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      lastSig.current = sig;
      return;
    }
    if (sig === lastSig.current) return;
    if (sig === pristineSig) return;
    if (lines.length === 0 && !name.trim()) return;
    const t = setTimeout(async () => {
      setSaving(true);
      const res = await saveQuote({ ...body, ...(id ? { id } : {}) });
      setSaving(false);
      if (res.ok && res.id) {
        lastSig.current = sig;
        setId(res.id);
        setNo(res.no ?? null);
        setSavedAt(clock());
        setError(null);
        mergeRow(rowFor(res.id, res.no ?? '', false));
      } else if (!res.ok) {
        setError(`${res.error ?? 'مش قادر أحفظ البيان.'} اللي كتبته لسه مكانه.`);
      }
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // The company block under the statement saves itself the same way.
  useEffect(() => {
    const s = JSON.stringify(co);
    if (s === coSig.current) return;
    coSig.current = s;
    if (coTimer.current) clearTimeout(coTimer.current);
    coTimer.current = setTimeout(() => {
      void saveCompany({ phone: co.phone, address: co.address, terms: co.terms });
    }, 1200);
  }, [co]);

  const sheetFor = (noStr: string): SheetQuote => ({
    no: noStr,
    date,
    valid: num(valid, 10),
    customer: body.customer,
    lines,
    withQty,
    discount: disc,
    note: note.trim(),
  });

  const resetAll = () => {
    setId(null);
    setNo(null);
    setPartyId('');
    setName('');
    setPhone('');
    setArea('');
    setDate(today);
    setValid('10');
    setNote('');
    setDiscount('');
    setWithQty(false);
    setSel({});
    setPrice({});
    setQty({});
    setError(null);
    skip.current = true;
  };

  const preview = async () => {
    if (lines.length === 0) {
      setError('اختار صنف واحد على الأقل الأول.');
      return;
    }
    setSaving(true);
    const res = await saveQuote({ ...body, ...(id ? { id } : {}) });
    setSaving(false);
    if (!res.ok) {
      setError(`${res.error ?? 'مش قادر أحفظ البيان.'} اللي كتبته لسه مكانه.`);
      return;
    }
    if (res.id) setId(res.id);
    if (res.no) setNo(res.no);
    lastSig.current = sig;
    setError(null);
    const n = res.no ?? no ?? '';
    setPreviewNo(n);
    setPreviewHtml(quoteDoc(sheetFor(n), co));
  };

  const print = async () => {
    if (id) {
      const res = await saveQuote({ ...body, id, printed: true });
      if (res.ok) mergeRow(rowFor(id, no ?? '', true));
    }
    frame.current?.contentWindow?.print();
  };

  const loadCopy = (row: SavedQuote) => {
    setId(null);
    setNo(null);
    setName(row.customer?.name ?? '');
    setPhone(row.customer?.phone ?? '');
    setArea(row.customer?.area ?? '');
    setDate(row.date);
    setValid(String(row.valid_days ?? 10));
    setNote(row.note ?? '');
    setDiscount(row.discount ? String(row.discount) : '');
    setWithQty(!!row.with_qty);
    setPartyId('');
    const nextSel: Record<string, boolean> = {};
    const nextPrice: Record<string, string> = {};
    const nextQty: Record<string, string> = {};
    for (const p of active) nextSel[p.id] = false;
    for (const l of row.lines ?? []) {
      const p = active.find((x) => x.id === (l as SheetLine & { product_id?: string }).product_id) ??
        active.find((x) => x.code === l.code);
      if (!p) continue;
      nextSel[p.id] = true;
      nextPrice[p.id] = String(l.price);
      if (l.cartons) nextQty[p.id] = String(l.cartons);
    }
    setSel(nextSel);
    setPrice(nextPrice);
    setQty(nextQty);
    skip.current = true;
    setError(null);
  };

  const removeRow = async (row: SavedQuote) => {
    if (!window.confirm(`تحذف البيان ${row.no}؟`)) return;
    const res = await deleteQuote(row.id);
    if (!res.ok) {
      setError(res.error ?? 'مش قادر أحذف البيان.');
      return;
    }
    setRows((rs) => rs.filter((r) => r.id !== row.id));
    if (id === row.id) resetAll();
  };

  const previewSaved = (row: SavedQuote) => {
    const sheet: SheetQuote = {
      no: row.no,
      date: row.date,
      valid: row.valid_days,
      customer: row.customer ?? {},
      lines: (row.lines ?? []).map((l) => {
        const p = active.find((x) => x.id === (l as SheetLine & { product_id?: string }).product_id) ?? active.find((x) => x.code === l.code);
        return {
          ...l,
          perCarton: l.perCarton ?? (Number(p?.per_carton) || 1),
          cartons: l.cartons ?? 0,
          group: l.group ?? p?.group ?? 'other',
        };
      }),
      withQty: !!row.with_qty,
      discount: Number(row.discount) || 0,
      note: row.note ?? '',
    };
    setPreviewNo(row.no);
    setPreviewHtml(quoteDoc(sheet, co));
  };

  const selectedCount = lines.length;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>بيان أسعار للعميل</h2>
          <p>
            اختار التاجر والأصناف، وعدّل سعر القطعة لو حابب. سعر الكرتونة بيتحسب لوحده = سعر القطعة ×
            عدد القطع في الكرتونة.
          </p>
        </div>
        <div className="actions">
          <span className="pill mute" style={{ alignSelf: 'center' }}>
            {saving ? 'بيتحفظ…' : savedAt ? `اتحفظ ${savedAt}` : 'بيتحفظ لوحده'}
          </span>
          <button type="button" className="btn" onClick={resetAll}>بيان جديد</button>
          <button type="button" className="btn primary" onClick={() => void preview()}>معاينة وطباعة</button>
        </div>
      </div>

      {error ? <div className="alert bad">{error}</div> : null}

      <div className="stack">
        <Card
          title="بيانات العميل"
          actions={no ? <Pill tone="info">{no}</Pill> : null}
        >
          <div className="pad stack">
            <div className="form-row">
              <div className="field">
                <label htmlFor="q-party">التاجر</label>
                <select
                  id="q-party"
                  value={partyId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPartyId(v);
                    const p = parties.find((x) => x.id === v);
                    if (p) {
                      setName(p.shop || p.name);
                      setPhone(p.phone ?? '');
                      setArea([p.area, p.address].filter(Boolean).join(' · '));
                    }
                  }}
                >
                  <option value="">عميل جديد (اكتب بياناته)</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="q-name">اسم العميل على البيان</label>
                <input
                  id="q-name"
                  value={name}
                  placeholder="مثال: محلات النور للكهرباء"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="q-phone">الموبايل</label>
                <input id="q-phone" value={phone} inputMode="tel" dir="ltr" onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="q-area">المنطقة / العنوان</label>
                <input id="q-area" value={area} onChange={(e) => setArea(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="q-date">تاريخ البيان</label>
                <input id="q-date" lang="en-GB" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="q-valid">سارٍ لمدة (يوم)</label>
                <input id="q-valid" type="number" min={0} value={valid} onChange={(e) => setValid(e.target.value)} />
              </div>
            </div>
            <div className="form-row">
              <div className="field" style={{ gridColumn: '1/-1' }}>
                <label htmlFor="q-note">ملاحظة للعميل (اختياري)</label>
                <input
                  id="q-note"
                  value={note}
                  placeholder="مثال: التوصيل مجاناً لحد المحل"
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              {withQty ? (
                <div className="field">
                  <label htmlFor="q-disc">خصم على الإجمالي</label>
                  <input
                    id="q-disc"
                    type="number"
                    min={0}
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </div>
              ) : null}
            </div>
            <details>
              <summary style={{ cursor: 'pointer', color: 'var(--brand)', fontSize: 13 }}>
                بيانات الشركة اللي بتظهر في أسفل البيان
              </summary>
              <div className="form-row" style={{ marginTop: 10 }}>
                <div className="field">
                  <label htmlFor="co-phone">تليفون الشركة</label>
                  <input
                    id="co-phone"
                    value={co.phone}
                    inputMode="tel"
                    dir="ltr"
                    onChange={(e) => setCo({ ...co, phone: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="co-addr">العنوان</label>
                  <input id="co-addr" value={co.address} onChange={(e) => setCo({ ...co, address: e.target.value })} />
                </div>
                <div className="field" style={{ gridColumn: '1/-1' }}>
                  <label htmlFor="co-terms">شروط ثابتة (كل سطر شرط)</label>
                  <textarea
                    id="co-terms"
                    rows={3}
                    value={co.terms}
                    placeholder="مثال: الدفع نقداً عند الاستلام"
                    onChange={(e) => setCo({ ...co, terms: e.target.value })}
                  />
                </div>
              </div>
              <div className="hint" style={{ marginTop: 6 }}>
                بتتحفظ مرة واحدة وتظهر في كل البيانات الجاية.
              </div>
            </details>
          </div>
        </Card>

        <Card
          title="الأصناف والأسعار"
          actions={
            <>
              <span className="muted">{selectedCount} صنف مختار</span>
              <label className="chk">
                <input type="checkbox" checked={withQty} onChange={(e) => setWithQty(e.target.checked)} />
                إضافة كميات وإجمالي (عرض سعر)
              </label>
            </>
          }
        >
          <div className="pad" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 0 }}>
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                className={'btn sm' + (group === g ? ' primary' : '')}
                onClick={() => setGroup(g)}
              >
                {g === 'all' ? 'الكل' : GROUPS[g]}
              </button>
            ))}
            <span style={{ marginInlineStart: 'auto' }} />
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setSel(Object.fromEntries(list.map((p) => [p.id, true])))}
            >
              تحديد الكل
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setSel(Object.fromEntries(list.map((p) => [p.id, false])))}
            >
              إلغاء التحديد
            </button>
          </div>

          {list.length ? (
            <div className="tbl-wrap" style={{ marginTop: 12 }}>
              <table className="qtbl">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}><span className="muted">في البيان</span></th>
                    <th>كود</th>
                    <th>الصنف</th>
                    <th className="n">قطعة/كرتونة</th>
                    <th className="n">سعر القطعة</th>
                    <th className="n">سعر الكرتونة</th>
                    {withQty ? <th className="n">كراتين</th> : null}
                    {withQty ? <th className="n">الإجمالي</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {list.map((p) => {
                    const on = isSel(p);
                    const pc = Number(p.per_carton) || 1;
                    const pr = num(priceOf(p));
                    const q = num(qty[p.id] ?? '');
                    const custom = price[p.id] !== undefined && num(price[p.id]) !== Number(p.wholesale_price);
                    return (
                      <tr key={p.id} className={on ? '' : 'off'}>
                        <td>
                          <input
                            type="checkbox"
                            checked={on}
                            aria-label={`ضيف ${p.name} للبيان`}
                            onChange={(e) => setSel((s) => ({ ...s, [p.id]: e.target.checked }))}
                          />
                        </td>
                        <td className="code">{p.code}</td>
                        <td>
                          {p.name}
                          {!Number(p.wholesale_price) ? (
                            <div className="hint">مفيش سعر جملة متسجل، اكتب سعر هنا</div>
                          ) : custom ? (
                            <div className="hint">سعر خاص · الجملة {fmt(p.wholesale_price)}</div>
                          ) : null}
                        </td>
                        <td className="n">{fmt0(pc)}</td>
                        <td className="n">
                          <input
                            className="cell"
                            type="number"
                            min={0}
                            step="0.01"
                            value={priceOf(p)}
                            aria-label={`سعر القطعة ${p.name}`}
                            onChange={(e) => setPrice((s) => ({ ...s, [p.id]: e.target.value }))}
                          />
                        </td>
                        <td className="n">
                          <b>{fmt(pr * pc)}</b>
                        </td>
                        {withQty ? (
                          <td className="n">
                            <input
                              className="cell"
                              style={{ width: 76 }}
                              type="number"
                              min={0}
                              step={1}
                              value={qty[p.id] ?? ''}
                              aria-label={`كراتين ${p.name}`}
                              onChange={(e) => setQty((s) => ({ ...s, [p.id]: e.target.value }))}
                            />
                          </td>
                        ) : null}
                        {withQty ? <td className="n">{fmt(pr * pc * q)}</td> : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="مفيش أصناف">ضيف الأصناف من صفحة الأصناف والأسعار.</Empty>
          )}

          {withQty ? (
            <div className="pad" style={{ display: 'flex', justifyContent: 'flex-start', gap: 18, flexWrap: 'wrap', borderTop: '1px solid var(--line)' }}>
              <span className="muted">عدد الكراتين: <b>{fmt0(totals.cartons)}</b> · <b>{fmt0(totals.pcs)}</b> قطعة</span>
              <span className="muted">الإجمالي: <b>{money(totals.sub)}</b></span>
              {disc ? <span className="muted">خصم: <b>− {money(disc)}</b></span> : null}
              <span className="muted">الصافي: <b>{money(totals.net)}</b></span>
            </div>
          ) : null}

          <div className="pad" style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--line)' }}>
            <button type="button" className="btn primary" onClick={() => void preview()}>
              معاينة وطباعة البيان
            </button>
          </div>
        </Card>

        <Card title="بيانات الأسعار المحفوظة" actions={<span className="muted">{rows.length}</span>}>
          {rows.length ? (
            <div className="list">
              {rows.map((q) => (
                <div className="row" key={q.id}>
                  <span className="code">{q.no}</span>
                  <div className="grow">
                    {q.customer?.name || 'بدون اسم'}
                    <div className="sub">
                      {q.date} · {fmt0((q.lines ?? []).length)} صنف
                      {Number(q.total) ? ` · ${money(q.total)}` : ''}
                      {q.printed_at ? ' · اتطبع' : ' · مسودة'}
                    </div>
                  </div>
                  <button type="button" className="btn sm" onClick={() => previewSaved(q)}>طباعة</button>
                  <button type="button" className="btn sm ghost" onClick={() => loadCopy(q)}>نسخة جديدة منه</button>
                  <button type="button" className="btn sm ghost" onClick={() => void removeRow(q)}>حذف</button>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="مفيش بيانات لسه">أول بيان تكتبه بيتحفظ هنا لوحده برقم علشان ترجعله.</Empty>
          )}
        </Card>
      </div>

      {previewHtml ? (
        <div
          role="dialog"
          aria-label="معاينة البيان"
          style={{ position: 'fixed', inset: 0, background: 'rgba(10,20,40,.55)', zIndex: 90, display: 'flex', flexDirection: 'column', padding: 16 }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, color: '#fff' }}>
            <b style={{ fontFamily: 'var(--f-display)' }}>معاينة البيان {previewNo}</b>
            <span style={{ marginInlineStart: 'auto' }} />
            <button type="button" className="btn primary" onClick={() => void print()}>طباعة</button>
            <button type="button" className="btn ghost" onClick={() => { setPreviewHtml(null); setPreviewNo(null); }}>
              إغلاق
            </button>
          </div>
          <iframe
            ref={frame}
            title="معاينة البيان"
            srcDoc={previewHtml}
            style={{ flex: 1, width: '100%', border: 0, borderRadius: 10, background: '#E9EDF3' }}
          />
        </div>
      ) : null}

      {!canPrice ? (
        <p className="hint" style={{ marginTop: 10 }}>حسابك مش مسموح له يعدّل أسعار البيع، فالأسعار بتظهر زي ما هي.</p>
      ) : null}
    </>
  );
}
