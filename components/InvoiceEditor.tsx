'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savePayment, savePurchase, saveSale } from '@/app/actions';
import { addDays, digits, dmy, fmt, fmt0, localPhone, money, num, r2, toE164 } from '@/lib/format';
import { invoiceTotal, lineTotal, unitCost } from '@/lib/rules';
import type { InvoiceLine, InvoiceRow, Packaging, Party, Payment, Product, Van } from '@/lib/types';

type Line = { key: string; product_id: string; cartons: string; qty: string; price: string };

export type EditorProps = {
  /** the signed-in role; a driver sells only from his own van (RLS enforces it anyway) */
  role?: string;
  products: Product[];
  packaging: Packaging[];
  parties: Party[];
  vans: Van[];
  stock: Record<string, number>;
  today: string;
  initial?: (InvoiceRow & { invoice_lines: InvoiceLine[] }) | null;
  orderId?: string | null;
  presetLines?: Line[];
  overdueByParty?: Record<string, number>;
  /** payments already recorded against this invoice (a purchase shows them, and a
   *  purchase can take a new one from this form) */
  payments?: Payment[];
  /** true = a purchase from a supplier: supplier wording and picker, no van, no
   *  sale collection, saved through save_purchase_invoice */
  purchase?: boolean;
  onClose: () => void;
};

let seq = 0;
const newLine = (): Line => ({ key: 'l' + ++seq, product_id: '', cartons: '', qty: '', price: '' });

export default function InvoiceEditor(props: EditorProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // a sale line at zero price (a new product whose selling price is not set yet) is
  // allowed, but only after he confirms it. The signature makes the confirmation
  // expire the moment the lines or the prices change.
  const [zeroConfirmed, setZeroConfirmed] = useState<string | null>(null);

  const initial = props.initial;
  const purchase = Boolean(props.purchase);
  const isDriver = props.role === 'driver';
  const [partyId, setPartyId] = useState(initial?.party_id ?? '');
  const [date, setDate] = useState(initial?.date ?? props.today);
  const [vanId, setVanId] = useState<string>(
    initial?.van_id ?? (props.role === 'driver' ? props.vans[0]?.id ?? '' : ''));
  const [payType, setPayType] = useState<'cash' | 'credit'>(initial?.pay_type ?? 'cash');
  const [dueDate, setDueDate] = useState(initial?.due_date ?? '');
  const [discount, setDiscount] = useState(initial ? String(initial.discount) : '');
  // On an edit the amount already collected is the starting point, so opening an
  // invoice and saving it again cannot quietly drop its payment.
  const initialPaid = (props.payments ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const [paid, setPaid] = useState(initialPaid > 0 ? String(r2(initialPaid)) : '');
  const [method, setMethod] = useState('كاش');
  const [note, setNote] = useState(initial?.note ?? '');
  const [driver, setDriver] = useState(initial?.driver ?? '');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('شيك');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(props.today);

  // Keying a stack of Adham's invoices one by one: the date and the van stay where
  // he left them for the next new invoice in the same sitting, so only the lines
  // change. A new sitting starts from today, never from a date left over from
  // another day.
  useEffect(() => {
    if (initial || purchase) return;
    const d = sessionStorage.getItem('target:sale-date');
    const v = sessionStorage.getItem('target:sale-van');
    if (d) setDate(d);
    if (v && props.vans.some((x) => x.id === v)) setVanId(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [payPending, startPay] = useTransition();
  const [lines, setLines] = useState<Line[]>(
    initial
      ? initial.invoice_lines.map((l) => ({
          key: 'l' + ++seq,
          product_id: l.product_id ?? '',
          cartons: String(l.cartons || ''),
          qty: String(l.qty),
          price: String(l.price),
        }))
      : props.presetLines?.length
        ? props.presetLines
        : [newLine()],
  );

  const productMap = useMemo(() => new Map(props.products.map((p) => [p.id, p])), [props.products]);
  const packMap = useMemo(() => new Map(props.packaging.map((p) => [p.id, p])), [props.packaging]);
  const party = props.parties.find((p) => p.id === partyId);

  // A walk-in invoice whose note carries a phone belongs to that customer when the
  // number matches exactly one of them, whatever way it was typed (01… or +20…).
  // Two customers on the same number stay بدون عميل rather than pick one for him.
  const noteMatch = useMemo(() => {
    if (purchase) return null;
    const wanted = [
      ...new Set(
        (digits(note).match(/\d[\d\s-]{8,}\d/g) ?? [])
          .map((m) => m.replace(/\D/g, ''))
          .filter((d) => d.length >= 10 && d.length <= 15)
          .map((d) => toE164(d)),
      ),
    ];
    if (!wanted.length) return null;
    const hits = props.parties.filter((p) =>
      [p.phone, p.phone2].some((ph) => ph && wanted.includes(toE164(ph))));
    return hits.length === 1 ? hits[0] : null;
  }, [note, props.parties, purchase]);

  // The picker follows the match, so he sees which customer the invoice went to
  // before saving and can set it back to بدون عميل if he wants it nameless.
  useEffect(() => {
    if (noteMatch && !partyId) setPartyId(noteMatch.id);
  }, [noteMatch, partyId]);
  const loc = vanId || 'main';

  const rows = lines.map((l) => {
    const product = productMap.get(l.product_id);
    const qty = num(l.qty);
    const price = num(l.price);
    return { ...l, product, qty, price, total: r2(qty * price) };
  });
  const subtotal = r2(rows.reduce((s, r) => s + r.total, 0));
  const total = r2(subtotal - num(discount));
  const paidNow = num(paid);

  const zeroLines = rows.filter((r) => r.product && r.qty > 0 && !(r.price > 0));
  const zeroSig = zeroLines.map((r) => `${r.product!.id}:${r.qty}:${r.price}`).join('|');
  const zeroNeedsConfirm = !purchase && zeroSig !== '' && zeroConfirmed !== zeroSig;

  const stockOf = (productId: string) => props.stock[`${loc}:${productId}`] ?? 0;
  const overStock = rows.filter((r) => r.product && r.qty > stockOf(r.product.id));
  const creditBlocked = payType === 'credit' && party && !party.credit_allowed;
  const overLimit =
    payType === 'credit' && party && Number(party.credit_limit) > 0
      ? Number(party.credit_limit)
      : 0;
  const overdueCount = party ? props.overdueByParty?.[party.id] ?? 0 : 0;

  function setLine(key: string, patch: Partial<Line>) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.cartons !== undefined && next.product_id) {
          const p = productMap.get(next.product_id);
          if (p) next.qty = String(num(patch.cartons) * Number(p.per_carton || 1));
        }
        if (patch.product_id) {
          const p = productMap.get(patch.product_id);
          if (p && !next.price) next.price = String(p.wholesale_price ?? '');
        }
        return next;
      }),
    );
  }

  function chooseProduct(key: string, productId: string) {
    const p = productMap.get(productId);
    setLine(key, { product_id: productId, price: p ? String(p.wholesale_price ?? '') : '' });
  }

  const invoicePayments = props.payments ?? [];
  const paidSoFar = invoicePayments.reduce((s, p) => s + Number(p.amount), 0);
  // a cheque number is optional and he usually has none, so the column only appears
  // when some payment actually carries a reference
  const hasRef = invoicePayments.some((p) => Boolean(p.reference));

  function addPayment() {
    setError(null);
    const amount = num(payAmount);
    if (!amount || amount <= 0) return setError('اكتب مبلغ الدفعة.');
    if (!partyId) return setError('اختار المورد الأول.');
    startPay(async () => {
      const res = await savePayment({
        party_id: partyId,
        invoice_id: initial?.id ?? null,
        date: payDate,
        amount,
        method: payMethod,
        reference: payRef.trim() || null,
      });
      if (!res.ok) return setError(res.error ?? 'الدفعة ماتسجلتش.');
      setPayAmount('');
      setPayRef('');
      setToast('اتسجلت الدفعة');
      router.refresh();
    });
  }

  function submit() {
    setError(null);
    if (purchase) {
      if (!partyId) return setError('اختار المورد الأول.');
      const picked = rows.filter((r) => r.product && r.qty > 0);
      if (!picked.length) return setError('ضيف صنف بكمية.');
      const payload = {
        id: initial?.id ?? null,
        type: initial?.type ?? 'factory',
        date,
        party_id: partyId,
        note: note || null,
        lines: picked.map((r) => ({
          product_id: r.product!.id,
          name: r.product!.name,
          cartons: num(r.cartons),
          qty: r.qty,
          price: r.price,
          total: r.total,
        })),
      };
      startTransition(async () => {
        const res = await savePurchase(payload);
        if (!res.ok) return setError(res.error ?? 'الحفظ ماتمّش.');
        setToast('اتحفظت الفاتورة');
        router.refresh();
        props.onClose();
      });
      return;
    }
    // a sale needs no customer: it is recorded as cash and still moves stock
    if (creditBlocked) return setError('العميل مش مسموح له بالآجل.');
    if (!rows.some((r) => r.product && r.qty > 0)) return setError('ضيف صنف بكمية.');
    // a line at zero price must be confirmed once, never saved silently
    if (zeroNeedsConfirm) {
      setZeroConfirmed(zeroSig);
      return setError(
        `السطور دي بسعر صفر: ${zeroLines.map((r) => r.product!.name).join('، ')}. لو البيع مجاني فعلًا دوس «حفظ» تاني للتأكيد، ولو لأ اكتب السعر.`,
      );
    }
    const payload = {
      id: initial?.id ?? null,
      date,
      party_id: partyId || null,
      van_id: vanId || null,
      pay_type: partyId ? payType : 'cash',
      due_date: payType === 'credit' ? dueDate || null : null,
      discount: num(discount),
      driver: driver || null,
      note: note || null,
      order_id: props.orderId ?? initial?.order_id ?? null,
      confirm_zero_price: zeroSig !== '' ? true : undefined,
      // An empty box on a cash sale means the whole invoice was paid, which is what
      // the sum box already shows; anything else would record a cash sale as unpaid.
      paid: partyId
        ? paid === ''
          ? payType === 'cash'
            ? total
            : initial
              ? null
              : 0
          : paidNow
        : 0,
      method,
      lines: rows
        .filter((r) => r.product && r.qty > 0)
        .map((r) => ({
          product_id: r.product!.id,
          name: r.product!.name,
          cartons: num(r.cartons),
          qty: r.qty,
          price: r.price,
          total: r.total,
        })),
    };
    startTransition(async () => {
      const res = await saveSale(payload);
      if (!res.ok) return setError(res.error ?? 'الحفظ ماتمّش.');
      setToast('اتحفظت الفاتورة');
      router.refresh();
      sessionStorage.setItem('target:sale-date', date);
      sessionStorage.setItem('target:sale-van', vanId);
      props.onClose();
    });
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="sheet wide">
        <header>
          <h3>
            {purchase
              ? initial
                ? 'تعديل فاتورة شراء'
                : 'فاتورة شراء جديدة'
              : initial
                ? 'تعديل فاتورة بيع'
                : 'فاتورة بيع جديدة'}
          </h3>
          <button className="btn sm ghost x" onClick={props.onClose} type="button">إغلاق</button>
        </header>
        <div className="sheet-body">
          {error ? <div className="note bad">{error}</div> : null}

          <div className="form-row">
            <div className="field span">
              <label>{purchase ? 'المورد' : 'العميل'}</label>
              <select
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  // nobody to bill means no credit to give
                  if (!e.target.value) setPayType('cash');
                }}
              >
                <option value="">{purchase ? '— اختار المورد —' : '— بدون عميل (كاش) —'}</option>
                {props.parties
                  .filter((p) => (purchase ? p.type !== 'customer' : p.type === 'customer') && p.active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.shop ? ' · ' + p.shop : ''}
                      {p.area ? ' · ' + p.area : ''}
                    </option>
                  ))}
              </select>
              {!purchase && !party ? (
                <div className="hint">
                  بدون عميل: الفاتورة كاش، بتخصم من المخزن، وبتدخل الأرباح — بس مش بتتسجل على حد ولا كتحصيل.
                </div>
              ) : null}
              {party ? (
                <div className="hint">
                  {purchase
                    ? [party.address || party.area, party.phone ? localPhone(party.phone) : '']
                        .filter(Boolean)
                        .join(' · ') || 'مورد'
                    : `${party.credit_allowed ? `آجل مسموح · حد ${money(party.credit_limit)} · ${party.credit_days || 15} يوم` : 'كاش بس (مش مسموح بالآجل)'}${
                        overdueCount ? ` · عليه ${overdueCount} فاتورة متأخرة` : ''
                      }`}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label>التاريخ</label>
              <input lang="en-GB" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>

            {!purchase ? (
            <div className="field">
              <label>البيع من</label>
              <select
                value={vanId}
                onChange={(e) => {
                  setVanId(e.target.value);
                  const v = props.vans.find((x) => x.id === e.target.value);
                  if (v?.driver_name) setDriver(v.driver_name);
                }}
              >
                {isDriver ? null : <option value="">المخزن الرئيسي</option>}
                {props.vans.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            ) : null}

            {!purchase ? (
            <div className="field">
              <label>المندوب</label>
              <input value={driver} onChange={(e) => setDriver(e.target.value)} placeholder="اسم المندوب" />
            </div>
            ) : null}

            {!purchase ? (
            <div className="field">
              <label>طريقة الدفع</label>
              <div className="seg">
                <button type="button" className={payType === 'cash' ? 'on' : ''} onClick={() => setPayType('cash')}>
                  كاش
                </button>
                <button
                  type="button"
                  className={payType === 'credit' ? 'on' : ''}
                  onClick={() => setPayType('credit')}
                  disabled={Boolean(!partyId || (party && !party.credit_allowed))}
                >
                  آجل
                </button>
              </div>
            </div>
            ) : null}

            {!purchase && payType === 'credit' ? (
              <div className="field">
                <label>ميعاد السداد</label>
                <input
                  lang="en-GB" type="date"
                  value={dueDate || addDays(date, Number(party?.credit_days || 15) || 15)}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            ) : null}
          </div>

          <div className="tbl-wrap">
            <table className="lines">
              <thead>
                <tr>
                  <th className="w-item">الصنف</th>
                  <th className="w-n">كراتين</th>
                  <th className="w-n">قطع</th>
                  <th className="w-n">سعر القطعة</th>
                  <th className="w-n">الإجمالي</th>
                  {!purchase ? <th className="w-n">المتاح</th> : null}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="w-item">
                      <select value={r.product_id} onChange={(e) => chooseProduct(r.key, e.target.value)}>
                        <option value="">— صنف —</option>
                        {props.products
                          .filter((p) => p.active)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              [{p.code}] {p.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="w-n">
                      <input
                        inputMode="decimal"
                        value={r.cartons}
                        onChange={(e) => setLine(r.key, { cartons: e.target.value })}
                      />
                    </td>
                    <td className="w-n">
                      <input inputMode="decimal" value={r.qty} onChange={(e) => setLine(r.key, { qty: e.target.value })} />
                    </td>
                    <td className="w-n">
                      <input inputMode="decimal" value={r.price} onChange={(e) => setLine(r.key, { price: e.target.value })} />
                    </td>
                    <td className="w-n num">{fmt(r.total)}</td>
                    {!purchase ? (
                      <td className="w-n num">
                        {r.product ? (
                          <span className={r.qty > stockOf(r.product.id) ? 'pill bad' : 'sub'}>{fmt0(stockOf(r.product.id))}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                    ) : null}
                    <td>
                      <button
                        type="button"
                        className="btn sm ghost"
                        onClick={() => setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== r.key) : prev))}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <button type="button" className="btn sm" onClick={() => setLines((prev) => [...prev, newLine()])}>
              + سطر
            </button>
          </div>

          {purchase && initial?.received_confirmed !== false ? (
            <div className="note">
              الفاتورة دي اتأكد استلامها، وكمياتها هي اللي حركت المخزن. تعديل أي كمية هيتوقف لحد ما تلغي تأكيد
              الاستلام من صفحة الفاتورة.
            </div>
          ) : null}
          {!purchase && overStock.length ? (
            <div className="note warn">
              في {overStock.length} سطر الكمية أكبر من المتاح في {loc === 'main' ? 'المخزن' : 'العربية'} — هيتسجل الرصيد بالسالب.
            </div>
          ) : null}
          {!purchase && creditBlocked ? (
            <div className="note bad">العميل مش مسموح له بالآجل. الحفظ ممنوع.</div>
          ) : null}
          {payType === 'credit' && overLimit > 0 && party ? (
            <div className="note warn">
              حد الآجل {money(overLimit)} — راجع الرصيد بعد الفاتورة.
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label>خصم</label>
              <input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
            </div>
            {!purchase ? (
            <div className="field">
              <label>المدفوع دلوقتي</label>
              <input
                inputMode="decimal"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                placeholder={payType === 'cash' ? fmt(total) : '0'}
              />
            </div>
            ) : null}
            {!purchase ? (
            <div className="field">
              <label>طريقة الدفع</label>
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                {['كاش', 'شيك', 'تحويل', 'محفظة'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            ) : null}
            <div className="field span">
              <label>ملاحظات</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          {!purchase && noteMatch && noteMatch.id === partyId ? (
            <div className="note">
              الفاتورة اتربطت بـ <b>{noteMatch.name}</b> من الرقم اللي في الملاحظة.
            </div>
          ) : null}

          <div className="sumbox">
            <span>إجمالي الأصناف</span>
            <b>{fmt(subtotal)}</b>
            <span>الخصم</span>
            <b>{fmt(num(discount))}</b>
            <span className="big">الإجمالي</span>
            <b className="big">{money(total)}</b>
            {!purchase ? (
              <>
                <span>المدفوع</span>
                <b>{fmt(paid === '' && payType === 'cash' ? total : paidNow)}</b>
                <span>الباقي</span>
                <b>{fmt(r2(total - (paid === '' && payType === 'cash' ? total : paidNow)))}</b>
              </>
            ) : null}
          </div>
          {purchase ? (
            <div style={{ marginTop: 14, border: '1px solid #dfe5ee', borderRadius: 8, padding: '10px 12px' }}>
              <div className="sub" style={{ marginBottom: 6 }}>الدفعات على الفاتورة</div>
              {invoicePayments.length ? (
                <div className="tbl-wrap">
                  <table style={{ fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>الطريقة</th>
                        {hasRef ? <th>المرجع</th> : null}
                        <th className="n">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoicePayments.map((p) => (
                        <tr key={p.id}>
                          <td>{dmy(p.date)}</td>
                          <td>{p.method}</td>
                          {hasRef ? <td>{p.reference || '—'}</td> : null}
                          <td className="n">{fmt(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="sub">مفيش دفعات مسجلة على الفاتورة.</div>
              )}
              <div className="sub" style={{ marginTop: 6 }}>
                المدفوع: {money(paidSoFar)} · الباقي: {money(r2(total - paidSoFar))}
              </div>
              <div className="form-row" style={{ marginTop: 8 }}>
                <div className="field">
                  <label>مبلغ الدفعة</label>
                  <input
                    inputMode="decimal"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder={String(r2(total - paidSoFar))}
                  />
                </div>
                <div className="field">
                  <label>طريقة الدفع</label>
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    {['شيك', 'كاش', 'إنستاباي', 'فودافون كاش', 'تحويل بنكي'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>{payMethod === 'شيك' ? 'رقم الشيك' : 'المرجع'}</label>
                  <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="اختياري" />
                </div>
                <div className="field">
                  <label>تاريخ الدفعة</label>
                  <input lang="en-GB" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                </div>
              </div>
              <button
                className="btn"
                type="button"
                style={{ marginTop: 8 }}
                disabled={payPending}
                onClick={addPayment}
              >
                {payPending ? 'بيسجل…' : 'تسجيل الدفعة'}
              </button>
            </div>
          ) : null}
        </div>
        <div className="sheet-foot">
          <button
            className="btn primary"
            type="button"
            onClick={submit}
            disabled={pending || (!purchase && Boolean(creditBlocked))}
          >
            {pending ? 'بيحفظ…' : 'حفظ الفاتورة'}
          </button>
          <button className="btn" type="button" onClick={props.onClose}>إلغاء</button>
          <span className="grow" />
          <span className="sub">{props.products.length} صنف متاح · {dmy(date)}</span>
        </div>
      </div>
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

/** Exported for the sales list preview column. */
export function costOf(product: Product | undefined, packaging: Map<string, Packaging>) {
  return unitCost(product, packaging);
}

export { lineTotal, invoiceTotal };
