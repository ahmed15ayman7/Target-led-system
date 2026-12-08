import { requireAuth } from '@/lib/auth';
import { dmy, money, todayCairo } from '@/lib/format';
import { loadParties, loadProducts } from '@/lib/data';
import { Card, Empty, Tile } from '@/components/ui';
import QuoteEditor from '@/components/QuoteEditor';

export const dynamic = 'force-dynamic';

type QuoteRow = {
  id: string;
  no: string;
  date: string;
  valid_days: number;
  customer: { name?: string; phone?: string } | null;
  lines: { name?: string; price?: number; qty?: number | null }[] | null;
  with_qty: boolean;
  discount: number;
  total: number;
};

export default async function QuotePage() {
  const auth = await requireAuth();
  const db = auth.db;
  const today = todayCairo();

  const [products, parties, quotesRes] = await Promise.all([
    loadProducts(db, auth.profile.role),
    loadParties(db, 'customer'),
    db.from('quotes').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }).limit(30),
  ]);
  const quotes = (quotesRes.data ?? []) as QuoteRow[];

  const month = today.slice(0, 7);
  const thisMonth = quotes.filter((q) => q.date.startsWith(month));

  return (
    <>
      <div className="page-head">
        <div>
          <h2>بيان أسعار</h2>
          <p>
            بيان بالأسعار للعميل، بترقيم Q. البيان مش فاتورة: مش بيحرّك مخزون ومش بيحسب آجل.
          </p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="بيانات الشهر" value={String(thisMonth.length)} tone="lead" />
        <Tile label="إجمالي الشهر" value={money(thisMonth.reduce((s, q) => s + Number(q.total), 0))} />
        <Tile label="آخر بيان" value={quotes[0]?.no ?? '—'} />
        <Tile label="كل البيانات" value={String(quotes.length)} />
      </div>

      <Card title="بيان جديد">
        <QuoteEditor
          products={products}
          parties={parties}
          today={today}
          canPrice={auth.profile.role !== 'warehouse'}
        />
      </Card>

      <div style={{ height: 16 }} />

      <Card title="البيانات المحفوظة">
        {quotes.length === 0 ? (
          <Empty title="مفيش بيانات لسه">اعمل أول بيان من الفورم فوق.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>الرقم</th>
                  <th>التاريخ</th>
                  <th>العميل</th>
                  <th className="n">أصناف</th>
                  <th className="n">الإجمالي</th>
                  <th className="n">صالح</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id}>
                    <td data-label="الرقم" className="code">{q.no}</td>
                    <td data-label="التاريخ" className="ltr">{dmy(q.date)}</td>
                    <td data-label="العميل">
                      {q.customer?.name ?? '—'}
                      {q.customer?.phone ? <div className="sub ltr">{q.customer.phone}</div> : null}
                    </td>
                    <td data-label="أصناف" className="n">{(q.lines ?? []).length}</td>
                    <td data-label="الإجمالي" className="n">{money(q.total)}</td>
                    <td data-label="صالح" className="n">{q.valid_days} يوم</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
