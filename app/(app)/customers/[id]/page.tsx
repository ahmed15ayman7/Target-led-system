import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAuth } from '@/lib/auth';
import { dmy, localPhone, money, todayCairo, waLink } from '@/lib/format';
import { loadBalances, loadInvoices, loadLines, loadParties, loadPayments } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { invoiceTotal } from '@/lib/rules';
import { Card, Empty, Pill, Tile } from '@/components/ui';
import PartyForm from '@/components/PartyForm';

export const dynamic = 'force-dynamic';

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const { data: party } = await db.from('parties').select('*').eq('id', id).maybeSingle();
  if (!party) notFound();

  const [invoices, payments, balances, open] = await Promise.all([
    loadInvoices(db, { type: 'sale' }),
    loadPayments(db, { partyId: id }),
    loadBalances(db),
    loadOpenAll(db),
  ]);
  const mine = invoices.filter((i) => i.party_id === id && i.status !== 'cancelled');
  const lines = await loadLines(db, mine.map((i) => i.id));
  const linesBy = new Map<string, typeof lines>();
  for (const l of lines) {
    const arr = linesBy.get(l.invoice_id) ?? [];
    arr.push(l);
    linesBy.set(l.invoice_id, arr);
  }
  const balance = Number(balances.find((b) => b.party_id === id)?.balance ?? 0);
  const openMine = open.filter((o) => o.party_id === id);
  const overdue = openMine.filter((o) => o.due < today);
  const bought = mine.reduce((s, i) => s + invoiceTotal(i, linesBy.get(i.id) ?? []), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>{party.name}</h2>
          <p>
            {party.shop ?? ''}
            {party.area ? ' · ' + party.area : ''}
            {party.phone ? ' · ' + localPhone(party.phone) : ''}
          </p>
        </div>
        <div className="actions">
          <Link className="btn" href="/customers">كل العملاء</Link>
          {party.phone ? (
            <a className="btn accent" href={waLink(party.phone)} target="_blank" rel="noreferrer">واتساب</a>
          ) : null}
          <Link className="btn primary" href="/sales?new=1">فاتورة بيع</Link>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <PartyForm
          canCredit={auth.profile.role === 'owner' || auth.profile.role === 'accountant'}
          party={{
            id: String(party.id),
            name: party.name ?? '',
            shop: party.shop ?? '',
            area: party.area ?? '',
            address: party.address ?? '',
            landmark: party.landmark ?? '',
            phone: party.phone ? localPhone(party.phone) : '',
            phone2: party.phone2 ? localPhone(party.phone2) : '',
            note: party.note ?? '',
            credit_allowed: Boolean(party.credit_allowed),
            credit_limit: party.credit_limit ? String(party.credit_limit) : '',
            credit_days: party.credit_days ? String(party.credit_days) : '',
          }}
        />
      </div>

      <div className="tiles">
        <Tile label="الرصيد" value={money(balance)} tone={balance > 0 ? 'bad' : 'good'} note={balance > 0 ? 'عليه' : 'مفيش مستحقات'} />
        <Tile label="إجمالي المشتريات" value={money(bought)} note={`${mine.length} فاتورة`} />
        <Tile label="فواتير مفتوحة" value={String(openMine.length)} note={overdue.length ? `${overdue.length} متأخرة` : 'مفيش متأخر'} />
        <Tile label="الآجل" value={party.credit_allowed ? money(party.credit_limit) : 'ممنوع'} note={`${party.credit_days || 15} يوم`} />
      </div>

      <div className="grid g2">
        <Card title="الفواتير المفتوحة والمتأخرة">
          {openMine.length === 0 ? (
            <Empty title="مفيش فواتير مفتوحة">كل الفواتير متسدة.</Empty>
          ) : (
            <div className="tbl-wrap cards">
              <table>
                <thead>
                  <tr>
                    <th>رقم</th>
                    <th>التاريخ</th>
                    <th>الاستحقاق</th>
                    <th className="n">الباقي</th>
                  </tr>
                </thead>
                <tbody>
                  {openMine.map((o) => (
                    <tr key={o.invoice_id}>
                      <td data-label="رقم" className="code">
                        <Link href={`/sales/${o.invoice_id}`}>{o.no}</Link>
                      </td>
                      <td data-label="التاريخ" className="ltr">{dmy(o.date)}</td>
                      <td data-label="الاستحقاق" className="ltr">
                        {dmy(o.due)} {o.due < today ? <Pill tone="bad">متأخرة</Pill> : null}
                      </td>
                      <td data-label="الباقي" className="n">{money(o.rest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="بيانات العميل">
          <div className="pad">
            <dl className="kv">
              <dt>الاسم</dt>
              <dd>{party.name}</dd>
              <dt>المحل</dt>
              <dd>{party.shop ?? '—'}</dd>
              <dt>النشاط</dt>
              <dd>{party.activity ?? '—'}</dd>
              <dt>الموبايل</dt>
              <dd className="ltr">{party.phone ? localPhone(party.phone) : '—'}</dd>
              <dt>موبايل تاني</dt>
              <dd className="ltr">{party.phone2 ? localPhone(party.phone2) : '—'}</dd>
              <dt>المنطقة</dt>
              <dd>{party.area ?? '—'}</dd>
              <dt>العنوان</dt>
              <dd>{party.address ?? '—'}</dd>
              <dt>علامة مميزة</dt>
              <dd>{party.landmark ?? '—'}</dd>
              <dt>رصيد افتتاحي</dt>
              <dd>{money(party.opening_balance)}</dd>
            </dl>
          </div>
        </Card>

        <Card title="كشف الحساب">
          {mine.length === 0 && payments.length === 0 ? (
            <Empty title="مفيش حركة">أول فاتورة أو تحصيل هيظهر هنا بالترتيب.</Empty>
          ) : (
            <div className="tbl-wrap cards">
              <table>
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>البيان</th>
                    <th className="n">مدين</th>
                    <th className="n">دائن</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...mine.map((i) => ({ date: i.date, label: `فاتورة ${i.no}`, debit: invoiceTotal(i, linesBy.get(i.id) ?? []), credit: 0, id: i.id })),
                    ...payments.map((p) => ({ date: p.date, label: `تحصيل · ${p.method}`, debit: 0, credit: Number(p.amount), id: p.id })),
                  ]
                    .sort((a, b) => (a.date < b.date ? -1 : 1))
                    .map((r) => (
                      <tr key={r.id}>
                        <td data-label="التاريخ" className="ltr">{dmy(r.date)}</td>
                        <td data-label="البيان">{r.label}</td>
                        <td data-label="مدين" className="n">{r.debit ? money(r.debit) : '—'}</td>
                        <td data-label="دائن" className="n">{r.credit ? money(r.credit) : '—'}</td>
                      </tr>
                    ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td data-label="التاريخ" colSpan={2}>الرصيد</td>
                    <td data-label="البيان" className="n" colSpan={2}>{money(balance)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
