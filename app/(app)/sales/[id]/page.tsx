import Link from 'next/link';
import { notFound } from 'next/navigation';
import Facets from '@/components/Facets';
import { requireAuth } from '@/lib/auth';
import { dmy, fmt, fmt0, localPhone, money, todayCairo } from '@/lib/format';
import { loadCompany, loadPackaging, loadParties, loadProducts, loadStock, loadVans } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { invoiceMessage, invoiceTotal } from '@/lib/rules';
import type { InvoiceLine, InvoiceRow, Party } from '@/lib/types';
import InvoiceActions from './InvoiceActions';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  new: 'جديدة',
  out: 'مع المندوب',
  delivered: 'اتسلّمت',
  cancelled: 'ملغاة',
};

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const { data: invoice } = await db.from('invoices').select('*, invoice_lines(*)').eq('id', id).maybeSingle();
  if (!invoice) notFound();
  const inv = invoice as InvoiceRow & { invoice_lines: InvoiceLine[] };
  const rawLines = inv.invoice_lines ?? [];

  const [partyRow, vanRow, company, paidRows, balanceRow, open, products, packaging, parties, vans, stock] =
    await Promise.all([
      db.from('parties').select('*').eq('id', inv.party_id).maybeSingle(),
      inv.van_id ? db.from('vans').select('*').eq('id', inv.van_id).maybeSingle() : Promise.resolve({ data: null }),
      loadCompany(db),
      db.from('payments').select('amount').eq('invoice_id', inv.id),
      db.from('v_party_balance').select('balance').eq('party_id', inv.party_id).maybeSingle(),
      loadOpenAll(db),
      loadProducts(db, auth.profile.role),
      loadPackaging(db),
      loadParties(db, 'customer'),
      loadVans(db, true),
      loadStock(db),
    ]);

  // lines follow the catalogue order (his invoice sequence), not the Arabic alphabet
  const orderOf = new Map(products.map((p, i) => [p.id, i]));
  const lines = rawLines.slice().sort((a, b) => {
    const ai = orderOf.get(a.product_id ?? '') ?? Number.MAX_SAFE_INTEGER;
    const bi = orderOf.get(b.product_id ?? '') ?? Number.MAX_SAFE_INTEGER;
    return ai !== bi ? ai - bi : a.name.localeCompare(b.name, 'ar');
  });

  const party = (partyRow.data ?? undefined) as Party | undefined;
  const van = (vanRow.data ?? undefined) as { name: string; driver_name: string | null } | undefined;
  const paid = (paidRows.data ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const balance = Number(balanceRow.data?.balance ?? 0);
  const total = invoiceTotal(inv, lines);
  const rest = total - paid;

  const overdueByParty: Record<string, number> = {};
  for (const o of open) if (o.due < today) overdueByParty[o.party_id] = (overdueByParty[o.party_id] ?? 0) + 1;

  const stockMap: Record<string, number> = {};
  for (const s of stock) stockMap[`${s.van_id ?? 'main'}:${s.product_id}`] = Number(s.qty);

  const codeOf = new Map(products.map((p) => [p.id, p.code]));
  const text = invoiceMessage(inv, lines, party, balance);
  const canEdit = auth.profile.role !== 'warehouse';
  const isFactory = inv.type === 'factory';

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h2>فاتورة {inv.no}</h2>
          <p>
            {party?.name ?? '—'} · {dmy(inv.date)} · {STATUS_LABEL[inv.status] ?? inv.status}
          </p>
        </div>
        <div className="actions">
          <Link className="btn" href="/sales">رجوع للفواتير</Link>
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
      />

      <div className="doc" style={{ marginTop: 16 }}>
        <div className="band">
          <Facets />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/logo-white.png" alt="تارجت" />
          <div className="ttl">
            <b>{isFactory ? 'فاتورة مصنع' : 'فاتورة بيع'}</b>
            <span>{isFactory ? 'Factory Invoice' : 'Sales Invoice'}</span>
          </div>
        </div>
        <div className="body">
          <div className="grid g2" style={{ marginBottom: 12 }}>
            <dl className="kv">
              <dt>{isFactory ? 'المصنع' : 'العميل'}</dt>
              <dd>{party?.name ?? '—'}{party?.shop ? ' · ' + party.shop : ''}</dd>
              <dt>الموبايل</dt>
              <dd className="ltr">{party?.phone ? localPhone(party.phone) : '—'}</dd>
              <dt>المنطقة</dt>
              <dd>{party?.area ?? '—'}</dd>
            </dl>
            <dl className="kv">
              <dt>الرقم</dt>
              <dd className="ltr">{inv.no}</dd>
              <dt>التاريخ</dt>
              <dd className="ltr">{dmy(inv.date)}</dd>
              <dt>الدفع</dt>
              <dd>{inv.pay_type === 'credit' ? `آجل حتى ${dmy(inv.due_date ?? inv.date)}` : 'كاش'}</dd>
              <dt>{isFactory ? 'إلى' : 'من'}</dt>
              <dd>{van ? van.name : 'المخزن الرئيسي'}{inv.driver ? ' · ' + inv.driver : ''}</dd>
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
            <span>المدفوع على الفاتورة</span>
            <b>{fmt(paid)}</b>
            <span>الباقي</span>
            <b>{fmt(rest)}</b>
            <span>رصيد الحساب الحالي</span>
            <b>{money(balance)}</b>
          </div>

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
