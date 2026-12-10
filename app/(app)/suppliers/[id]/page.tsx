import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { dmy, money, r2 } from '@/lib/format';
import { loadParties } from '@/lib/data';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

type InvRow = { id: string; no: string; type: string; date: string; status: string; note: string | null };
type PayRow = { id: string; date: string; amount: number; method: string; reference: string | null; note: string | null; invoice_id: string | null };

const TYPE_WORD: Record<string, string> = {
  factory: 'بضاعة من المصنع',
  pack: 'تغليف',
  sale: 'بيع',
  purchase: 'شراء',
};

/** One supplier or factory, with every invoice and every payment it ever had, newest
 *  first, and the running balance next to each line. The balance at the top is the
 *  same number v_party_balance reports everywhere else in the app. */
export default async function SupplierStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(['owner', 'accountant', 'warehouse']);
  const db = auth.db;
  const { id } = await params;

  const parties = await loadParties(db);
  const party = parties.find((p) => p.id === id);
  if (!party) notFound();

  const [{ data: invData }, { data: payData }, { data: balData }] = await Promise.all([
    db
      .from('invoices')
      .select('id,no,type,date,status,note')
      .eq('party_id', id)
      .order('date', { ascending: true }),
    db
      .from('payments')
      .select('id,date,amount,method,reference,note,invoice_id')
      .eq('party_id', id)
      .order('date', { ascending: true }),
    db.from('v_party_balance').select('balance,balance_kind,last_deal').eq('party_id', id).maybeSingle(),
  ]);

  const invoices = ((invData ?? []) as InvRow[]).filter((i) => i.status !== 'cancelled');
  const payments = (payData ?? []) as PayRow[];
  const balance = Number(balData?.balance ?? 0);
  const kind = (balData?.balance_kind as string | null) ?? (party.type === 'customer' ? 'receivable' : 'payable');

  // invoices raise what we owe (or what is owed to us), payments settle it. The lines
  // are built oldest first so the running balance reads like a ledger, then reversed
  // for display: newest at the top, with the balance as it stood after that line.
  type Line = {
    key: string;
    date: string;
    kind: 'invoice' | 'payment';
    label: string;
    ref: string;
    /** true only for a document number (F-0002): an Arabic method name must not go
     *  into the LTR code style, it clips at the front and reads backwards */
    refCode: boolean;
    href?: string;
    debit: number; // what the invoice adds
    credit: number; // what the payment settles
    running: number;
    note: string | null;
  };
  const raw = [
    ...invoices.map((i) => ({
      key: 'i' + i.id,
      date: i.date,
      kind: 'invoice' as const,
      label: TYPE_WORD[i.type] ?? i.type,
      ref: i.no,
      href: i.type === 'sale' ? `/sales/${i.id}` : `/purchases/${i.id}`,
      amount: null as number | null,
      id: i.id,
      note: i.note,
    })),
    ...payments.map((p) => ({
      key: 'p' + p.id,
      date: p.date,
      kind: 'payment' as const,
      label: 'دفعة',
      ref: p.method,
      amount: Number(p.amount),
      id: p.id,
      note: p.reference ? `مرجع: ${p.reference}` : p.note,
    })),
  ].sort((a, b) => (a.date === b.date ? (a.kind === 'invoice' ? -1 : 1) : a.date < b.date ? -1 : 1));

  // invoice totals, one query for the whole set
  const ids = invoices.map((i) => i.id);
  const { data: lineData } = ids.length
    ? await db.from('invoice_lines').select('invoice_id,total').in('invoice_id', ids)
    : { data: [] as { invoice_id: string; total: number }[] };
  const invoiceTotal = new Map<string, number>();
  for (const l of (lineData ?? []) as { invoice_id: string; total: number }[]) {
    invoiceTotal.set(l.invoice_id, r2((invoiceTotal.get(l.invoice_id) ?? 0) + Number(l.total)));
  }

  let running = 0;
  const lines: Line[] = raw.map((r) => {
    const debit = r.kind === 'invoice' ? invoiceTotal.get(r.id) ?? 0 : 0;
    const credit = r.kind === 'payment' ? r.amount ?? 0 : 0;
    running = r2(running + debit - credit);
    return {
      key: r.key,
      date: r.date,
      kind: r.kind,
      label: r.label,
      ref: r.ref,
      refCode: r.kind === 'invoice',
      href: 'href' in r ? r.href : undefined,
      debit,
      credit,
      running,
      note: r.note,
    };
  });
  const shown = [...lines].reverse();

  const totalInvoiced = r2(lines.reduce((s, l) => s + l.debit, 0));
  const totalPaid = r2(lines.reduce((s, l) => s + l.credit, 0));
  const lastDeal = balData?.last_deal ? dmy(String(balData.last_deal)) : '—';
  const owedByUs = kind === 'payable';

  return (
    <>
      <div className="page-head">
        <div>
          <h2>{party.name}</h2>
          <p>
            {party.type === 'factory' ? 'مصنع' : party.type === 'supplier' ? 'مورد' : party.type === 'customer' ? 'عميل' : party.type}
            {party.phone ? ` · ${party.phone}` : ''}
            {party.address ? ` · ${party.address}` : ''}
          </p>
        </div>
        <div className="actions">
          <Link className="btn sm" href="/suppliers">رجوع للمشتريات</Link>
        </div>
      </div>

      <div className="tiles">
        <Tile
          label={owedByUs ? 'الباقي للمورد' : 'الباقي علينا'}
          value={money(Math.abs(balance))}
          tone={Math.abs(balance) > 0 ? 'lead' : undefined}
          note={balance === 0 ? 'الحساب مقفول' : owedByUs ? 'علينا' : 'ليه'}
        />
        <Tile label="إجمالي الفواتير" value={money(totalInvoiced)} note={`${invoices.length} فاتورة`} />
        <Tile label="إجمالي المدفوع" value={money(totalPaid)} note={`${payments.length} دفعة`} />
        <Tile label="آخر حركة" value={lastDeal} />
      </div>

      <Card title="كشف الحساب">
        {shown.length === 0 ? (
          <Empty title="مفيش حركات">مفيش فواتير ولا دفعات على الحساب ده.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الحركة</th>
                  <th>المرجع</th>
                  <th className="n">فاتورة</th>
                  <th className="n">دفعة</th>
                  <th className="n">الرصيد</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.key}>
                    <td data-label="التاريخ" className="ltr">{dmy(l.date)}</td>
                    <td data-label="الحركة">
                      {l.kind === 'invoice' ? l.label : <Pill tone="ok">دفعة</Pill>}
                      {l.note ? <div className="sub">{l.note}</div> : null}
                    </td>
                    <td data-label="المرجع" className={l.refCode ? 'code' : undefined}>{l.ref}</td>
                    <td data-label="فاتورة" className="n">{l.debit ? money(l.debit) : '—'}</td>
                    <td data-label="دفعة" className="n">{l.credit ? money(l.credit) : '—'}</td>
                    <td data-label="الرصيد" className="n">{money(l.running)}</td>
                    <td>
                      {l.href ? (
                        <Link className="btn sm" href={l.href}>
                          عرض
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="التاريخ" colSpan={3}>الإجمالي</td>
                  <td data-label="فاتورة" className="n">{money(totalInvoiced)}</td>
                  <td data-label="دفعة" className="n">{money(totalPaid)}</td>
                  <td data-label="الرصيد" className="n">{money(balance)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
