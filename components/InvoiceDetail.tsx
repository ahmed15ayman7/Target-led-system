import Link from 'next/link';
import { notFound } from 'next/navigation';
import Facets from '@/components/Facets';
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
      db.from('payments').select('id,date,amount,method,reference,note').eq('invoice_id', inv.id).order('date'),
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
  // what this sale cost and made, from the cost frozen on each line
  const showProfit = !isPurchase && (auth.profile.role === 'owner' || auth.profile.role === 'accountant');
  const lineCost = rawLines.reduce((s, l) => s + (l.cost != null ? Number(l.cost) * Number(l.qty) : 0), 0);
  const costMissing = rawLines.some((l) => l.product_id && l.cost == null);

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
            {showProfit ? (
              <>
                <span>التكلفة (وقت البيع)</span>
                <b>{costMissing ? 'فيه صنف من غير تكلفة' : fmt(lineCost)}</b>
                <span>الربح</span>
                <b>{costMissing ? '—' : money(r2(total - lineCost))}</b>
              </>
            ) : null}
            <span>{noPartySale ? 'مدفوع كاش' : 'المدفوع على الفاتورة'}</span>
            <b>{fmt(paidShown)}</b>
            <span>الباقي</span>
            <b>{fmt(restShown)}</b>
            <span>{isPurchase ? 'المستحق للمورد' : 'رصيد الحساب الحالي'}</span>
            <b>{money(balance)}</b>
          </div>

          {isPurchase ? (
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
                        <th className="n">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td>{dmy(p.date)}</td>
                          <td>{p.method}</td>
                          {hasPaymentRef ? <td>{p.reference || '—'}</td> : null}
                          <td className="n">{fmt(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="sub">مفيش دفعات مسجلة على الفاتورة.</div>
              )}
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
