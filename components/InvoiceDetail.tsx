import Link from 'next/link';
import { notFound } from 'next/navigation';
import Facets from '@/components/Facets';
import PaymentEditor from '@/components/PaymentEditor';
import { Pill } from '@/components/ui';
import { requireAuth } from '@/lib/auth';
import { dmy, fmt, fmt0, localPhone, money, r2, todayCairo } from '@/lib/format';
import { loadCompany, loadPackaging, loadParties, loadPartyPaymentMethods, loadProducts, loadStock, loadVans } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { invoiceMessage, invoiceTotal, purchaseMessage } from '@/lib/rules';
import type { InvoiceLine, InvoiceRow, Party, Payment } from '@/lib/types';
import InvoiceActions from '@/components/InvoiceActions';

export const dynamic = 'force-dynamic';

const METHOD_LABEL: Record<string, string> = {
  instapay: 'إنستاباي',
  vodafone_cash: 'فودافون كاش',
  bank: 'تحويل بنكي',
  other: 'تحويل',
};

const STATUS_LABEL: Record<string, string> = {
  new: 'جديدة',
  out: 'مع المندوب',
  delivered: 'اتسلّمت',
  cancelled: 'ملغاة',
};

/** one row of payment_edits (0023) */
type PaymentEditRow = {
  payment_id: string | null;
  action: 'create' | 'update' | 'delete';
  before: { amount?: number | null } | null;
  after: { amount?: number | null } | null;
  reason: string | null;
  changed_at: string;
  changed_by: string | null;
};

const ACTION_WORD: Record<string, string> = {
  update: 'اتعدّلت',
  delete: 'اتحذفت',
  create: 'اتسجلت',
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** a timestamp shown in Cairo time as dd/mm hh:mm */
function when(iso: string): string {
  const d = new Date(new Date(iso).toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export default async function InvoiceDetail({ id }: { id: string }) {
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const { data: invoice } = await db.from('invoices').select('*, invoice_lines(*)').eq('id', id).maybeSingle();
  if (!invoice) notFound();
  const inv = invoice as InvoiceRow & { invoice_lines: InvoiceLine[] };
  const isPurchase = inv.type !== 'sale';
  const rawLines = inv.invoice_lines ?? [];

  const [partyRow, vanRow, company, paidRows, balanceRow, open, products, packaging, parties, vans, stock] =
    await Promise.all([
      db.from('parties').select('*').eq('id', inv.party_id).maybeSingle(),
      inv.van_id ? db.from('vans').select('*').eq('id', inv.van_id).maybeSingle() : Promise.resolve({ data: null }),
      loadCompany(db),
      db.from('payments').select('id,party_id,date,amount,method,reference,note,van_id,invoice_id').eq('invoice_id', inv.id).order('date'),
      db.from('v_party_balance').select('balance').eq('party_id', inv.party_id).maybeSingle(),
      loadOpenAll(db),
      loadProducts(db, auth.profile.role),
      loadPackaging(db),
      loadParties(db),
      loadVans(db, true),
      loadStock(db),
    ]);

  const paymentMethods = inv.type === 'factory' ? await loadPartyPaymentMethods(db, inv.party_id) : [];
  const receivedBy = inv.received_confirmed_by
    ? (await db.from('profiles').select('full_name').eq('id', inv.received_confirmed_by).maybeSingle()).data?.full_name ?? null
    : null;
  const receivedOn = inv.received_confirmed_at
    ? dmy(new Date(inv.received_confirmed_at).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }))
    : null;

  // lines follow the product code (p01, p02, ...), the order he asked for everywhere
  const codeForLine = new Map(products.map((p) => [p.id, p.code]));
  const lines = rawLines.slice().sort((a, b) => {
    const ac = codeForLine.get(a.product_id ?? '') ?? '';
    const bc = codeForLine.get(b.product_id ?? '') ?? '';
    if (ac !== bc) return ac < bc ? -1 : 1;
    return a.name.localeCompare(b.name, 'ar');
  });

  const party = (partyRow.data ?? undefined) as Party | undefined;
  const van = (vanRow.data ?? undefined) as { name: string; driver_name: string | null } | undefined;
  const payments = (paidRows.data ?? []) as Payment[];
  const hasPaymentRef = payments.some((p) => Boolean(p.reference));

  // who changed what on these payments, so an edit like 4,828 -> 4,649 is readable
  // from the invoice itself and not only from a note on the row (0023)
  const { data: editRows } = await db
    .from('payment_edits')
    .select('payment_id,action,before,after,reason,changed_at,changed_by')
    .eq('invoice_id', inv.id)
    .order('changed_at', { ascending: false });
  const edits = (editRows ?? []) as PaymentEditRow[];
  const editorIds = [...new Set(edits.map((r) => r.changed_by).filter(Boolean))] as string[];
  const { data: editorRows } = editorIds.length
    ? await db.from('profiles').select('id,full_name').in('id', editorIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const editorName = new Map(
    ((editorRows ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]),
  );
  const lastEdit = new Map<string, string>();
  for (const r of edits) {
    if (!r.payment_id || lastEdit.has(r.payment_id) || r.action === 'create') continue;
    const who = r.changed_by ? editorName.get(r.changed_by) ?? 'مستخدم' : 'مستخدم';
    const from = Number(r.before?.amount ?? 0);
    const to = Number(r.after?.amount ?? 0);
    const moved = r.action === 'update' && from !== to ? ` من ${fmt0(from)} إلى ${fmt0(to)}` : '';
    lastEdit.set(r.payment_id, `${ACTION_WORD[r.action] ?? r.action}${moved} · ${who} · ${when(r.changed_at)}`);
  }
  // the office edits a recorded payment; a driver never edits anyone else's money
  const canEditPayment = auth.profile.role === 'owner' || auth.profile.role === 'accountant';
  const paid = payments.reduce((s, p) => s + Number(p.amount), 0);
  const balance = Number(balanceRow.data?.balance ?? 0);
  const total = invoiceTotal(inv, lines);
  const rest = total - paid;
  // a sale with no customer is cash over the counter: the money came in with the
  // goods, there is just no payment row because there is no account to credit
  const noPartySale = !isPurchase && !inv.party_id;
  const paidShown = noPartySale ? total : paid;
  const restShown = noPartySale ? 0 : rest;

  const overdueByParty: Record<string, number> = {};
  for (const o of open) if (o.due < today) overdueByParty[o.party_id] = (overdueByParty[o.party_id] ?? 0) + 1;

  const stockMap: Record<string, number> = {};
  for (const s of stock) stockMap[`${s.van_id ?? 'main'}:${s.product_id}`] = Number(s.qty);

  const codeOf = new Map(products.map((p) => [p.id, p.code]));
  const text = isPurchase
    ? purchaseMessage(
        inv,
        lines,
        party,
        paid,
        rest,
        balance,
        paymentMethods,
        company.legal_name,
        company.legal_name || 'تارجت للأدوات الكهربائية',
      )
    : invoiceMessage(inv, lines, party, balance);
  const canEdit = auth.profile.role !== 'warehouse';

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h2>فاتورة {inv.no}</h2>
          <p>
            {party?.name ?? (isPurchase ? '—' : 'بدون عميل')} · {dmy(inv.date)} · {STATUS_LABEL[inv.status] ?? inv.status}
          </p>
        </div>
        <div className="actions">
          <Link className="btn" href={isPurchase ? '/suppliers' : '/sales'}>
            {isPurchase ? 'رجوع للمشتريات' : 'رجوع للفواتير'}
          </Link>
        </div>
      </div>

      <InvoiceActions
        role={auth.profile.role}
        invoice={inv}
        text={text}
        phone={party?.phone ?? null}
        products={products}
        packaging={packaging}
        parties={parties}
        vans={vans}
        stock={stockMap}
        today={today}
        overdueByParty={overdueByParty}
        canEdit={canEdit}
        canDelete={auth.profile.role === 'owner'}
        balance={balance}
        payments={payments}
        purchase={isPurchase}
      />

      <div className="doc" style={{ marginTop: 16 }}>
        <div className="band">
          <Facets />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/logo-white.png" alt="تارجت" />
          <div className="ttl">
            <b>{isPurchase ? 'فاتورة شراء' : 'فاتورة بيع'}</b>
            <span>{isPurchase ? 'Purchase Invoice' : 'Sales Invoice'}</span>
          </div>
        </div>
        <div className="body">
          <div className="grid g2" style={{ marginBottom: 12 }}>
            <dl className="kv">
              <dt>{isPurchase ? 'المورد' : 'العميل'}</dt>
              <dd>{party?.name ?? (isPurchase ? '—' : 'بدون عميل')}{party?.shop ? ' · ' + party.shop : ''}</dd>
              <dt>الموبايل</dt>
              <dd className="ltr">
                {party?.phone ? localPhone(party.phone) : '—'}
                {isPurchase && party?.phone2 ? ' · ' + localPhone(party.phone2) : ''}
              </dd>
              <dt>{isPurchase ? 'العنوان' : 'المنطقة'}</dt>
              <dd>{(isPurchase ? party?.address ?? party?.area : party?.area) ?? '—'}</dd>
            </dl>
            <dl className="kv">
              <dt>الرقم</dt>
              <dd className="ltr">{inv.no}</dd>
              <dt>التاريخ</dt>
              <dd className="ltr">{dmy(inv.date)}</dd>
              {isPurchase ? (
                <>
                  <dt>الدفع</dt>
                  <dd>
                    {payments.length
                      ? payments.map((p) => `${p.method} ${fmt(p.amount)}`).join(' · ')
                      : 'لسه مدفعش'}
                  </dd>
                </>
              ) : (
                <>
                  <dt>الدفع</dt>
                  <dd>{inv.pay_type === 'credit' ? `آجل حتى ${dmy(inv.due_date ?? inv.date)}` : 'كاش'}</dd>
                </>
              )}
              <dt>{isPurchase ? 'إلى' : 'من'}</dt>
              <dd>{van ? van.name : 'المخزن الرئيسي'}{inv.driver ? ' · ' + inv.driver : ''}</dd>
              {isPurchase ? (
                <>
                  <dt>المستلم</dt>
                  <dd>{company.legal_name || '—'}</dd>
                  <dt>الاستلام</dt>
                  <dd>
                    {inv.received_confirmed === false
                      ? 'لسه ما اتأكدش — مش بتحرّك المخزن'
                      : `اتأكد${receivedOn ? ' ' + receivedOn : ''}${receivedBy ? ' · ' + receivedBy : ''}`}
                  </dd>
                </>
              ) : null}
            </dl>
          </div>

          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>م</th>
                  <th>الكود</th>
                  <th>الصنف</th>
                  <th className="n">كراتين</th>
                  <th className="n">قطع</th>
                  <th className="n">سعر القطعة</th>
                  <th className="n">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, idx) => (
                  <tr key={l.id}>
                    <td>{idx + 1}</td>
                    <td className="code">{l.product_id ? codeOf.get(l.product_id) ?? l.product_id : '—'}</td>
                    <td>{l.name}</td>
                    <td className="n">{Number(l.cartons) ? fmt0(l.cartons) : '—'}</td>
                    <td className="n">{fmt0(l.qty)}</td>
                    <td className="n">{fmt(l.price)}</td>
                    <td className="n">{fmt(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sumbox" style={{ marginTop: 14 }}>
            <span>إجمالي الأصناف</span>
            <b>{fmt(total + Number(inv.discount || 0))}</b>
            <span>الخصم</span>
            <b>{fmt(inv.discount)}</b>
            <span className="big">الصافي</span>
            <b className="big">{money(total)}</b>
            <span>{noPartySale ? 'مدفوع كاش' : 'المدفوع على الفاتورة'}</span>
            <b>{fmt(paidShown)}</b>
            <span>الباقي</span>
            <b>{fmt(restShown)}</b>
            <span>{isPurchase ? 'المستحق للمورد' : 'رصيد الحساب الحالي'}</span>
            <b>{money(balance)}</b>
          </div>

          {payments.length || isPurchase ? (
            <div style={{ marginTop: 14, border: '1px solid #dfe5ee', borderRadius: 8, padding: '8px 10px' }}>
              <div className="sub" style={{ marginBottom: 6 }}>الدفعات على الفاتورة</div>
              {payments.length ? (
                <div className="tbl-wrap">
                  <table style={{ fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>الطريقة</th>
                        {hasPaymentRef ? <th>المرجع</th> : null}
                        <th>ملاحظة</th>
                        <th className="n">المبلغ</th>
                        <th className="no-print" />
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td>{dmy(p.date)}</td>
                          <td>{p.method}</td>
                          {hasPaymentRef ? <td>{p.reference || '—'}</td> : null}
                          <td>
                            {p.note || '—'}
                            {lastEdit.get(p.id) ? <div className="sub">{lastEdit.get(p.id)}</div> : null}
                          </td>
                          <td className="n">{fmt(p.amount)}</td>
                          <td className="no-print">
                            {canEditPayment ? (
                              <PaymentEditor
                                payment={p}
                                invoiceTotal={total}
                                otherPaid={r2(paid - Number(p.amount))}
                                lastEdit={lastEdit.get(p.id) ?? null}
                              />
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="sub">مفيش دفعات مسجلة على الفاتورة.</div>
              )}
              <div className="sub" style={{ marginTop: 6 }}>
                المدفوع: {money(paid)} · الباقي: {money(rest)}
              </div>
              {edits.length ? (
                <details className="no-print" style={{ marginTop: 8 }}>
                  <summary className="sub">سجل تعديلات الدفعات ({edits.length})</summary>
                  <div className="list">
                    {edits.map((r, idx) => (
                      <div className="row" key={`${r.payment_id ?? 'x'}-${r.changed_at}-${idx}`}>
                        <div className="grow">
                          {ACTION_WORD[r.action] ?? r.action}
                          {r.action === 'update'
                            ? ` · من ${fmt(r.before?.amount ?? 0)} إلى ${fmt(r.after?.amount ?? 0)}`
                            : ''}
                          {r.action === 'delete' ? ` · كانت ${fmt(r.before?.amount ?? 0)}` : ''}
                          {r.reason ? ` · ${r.reason}` : ''}
                        </div>
                        <Pill tone="mute">
                          {`${r.changed_by ? editorName.get(r.changed_by) ?? 'مستخدم' : 'مستخدم'} · ${when(r.changed_at)}`}
                        </Pill>
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}

          {isPurchase && paymentMethods.length ? (
            <div style={{ marginTop: 14, border: '1px solid #dfe5ee', borderRadius: 8, padding: '8px 10px' }}>
              <div className="sub" style={{ marginBottom: 4 }}>بيانات التحويل للمورد</div>
              {paymentMethods.map((m) => (
                <div key={m.id} className="sub">
                  {METHOD_LABEL[m.method] ?? m.method}: <span className="ltr">{m.number}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 14 }}>
            {paid >= total && total > 0 ? <span className="stamp">مدفوعة</span> : paid > 0 ? <span className="stamp">مدفوع جزء</span> : null}
            <span className="sub">
              {company.address ? company.address + ' · ' : ''}
              {company.phone}
            </span>
          </div>

          {company.terms ? (
            <div className="sub" style={{ whiteSpace: 'pre-line', marginTop: 10 }}>{company.terms}</div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 26, gap: 12 }}>
            <div className="sub">توقيع المستلم: ................................</div>
            <div className="sub">ختم الشركة: ................................</div>
          </div>
        </div>
      </div>
    </>
  );
}
