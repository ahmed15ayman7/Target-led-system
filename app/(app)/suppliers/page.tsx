import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { dmy, money, r2, todayCairo } from '@/lib/format';
import { loadPackaging, loadParties, loadProducts } from '@/lib/data';
import { loadInvoicesWithLines } from '@/lib/data-extra';
import { Card, Empty, Pill, Tile } from '@/components/ui';
import PurchaseEditor from '@/components/PurchaseEditor';

export const dynamic = 'force-dynamic';

export default async function SuppliersPage() {
  const auth = await requireRole(['owner', 'accountant', 'warehouse']);
  const db = auth.db;

  const [parties, products, packaging, factory, pack] = await Promise.all([
    loadParties(db),
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadInvoicesWithLines(db, { type: 'factory', limit: 40 }),
    loadInvoicesWithLines(db, { type: 'pack', limit: 40 }),
  ]);

  const balances = new Map<string, number>();
  {
    const { data } = await db.from('v_party_balance').select('party_id,balance');
    for (const r of (data ?? []) as { party_id: string; balance: number }[]) {
      balances.set(r.party_id, Number(r.balance));
    }
  }

  const partyName = new Map(parties.map((p) => [p.id, p.name]));
  const factoryParties = parties.filter((p) => p.type === 'factory');
  const supplierParties = parties.filter((p) => p.type === 'supplier');

  const invoices = [...factory, ...pack].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const totalOf = (inv: (typeof invoices)[number]) =>
    r2((inv.invoice_lines ?? []).reduce((s, l) => s + Number(l.total), 0));

  const factoryBalance = factoryParties.reduce((s, p) => s + (balances.get(p.id) ?? 0), 0);
  const supplierBalance = supplierParties.reduce((s, p) => s + (balances.get(p.id) ?? 0), 0);
  const unconfirmed = invoices.filter((i) => i.received_confirmed === false);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>المصنع والموردين</h2>
          <p>فاتورة الشراء بتدخل البضاعة للمخزن، وبتخصم العلب والكراتين لوحدها من مخزن التغليف.</p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="رصيد المصنع" value={money(factoryBalance)} tone="lead" note="علينا" />
        <Tile label="رصيد الموردين" value={money(supplierBalance)} note="علينا" />
        <Tile
          label="استلام غير مؤكد"
          value={String(unconfirmed.length)}
          tone={unconfirmed.length ? 'bad' : undefined}
          note="مش بتحرّك المخزون"
        />
        <Tile label="فواتير شراء" value={String(invoices.length)} />
      </div>

      <PurchaseEditor
        parties={parties}
        products={products}
        packaging={packaging}
        today={todayCairo()}
      />

      <div style={{ height: 16 }} />

      <Card title="كشف حساب المصنع أو المورد">
        {[...factoryParties, ...supplierParties].length === 0 ? (
          <Empty title="مفيش مصنعين أو موردين">ضيفهم من العملاء والموردين الأول.</Empty>
        ) : (
          <div className="list">
            {[...factoryParties, ...supplierParties].map((p) => (
              <div className="row" key={p.id}>
                <div className="grow">
                  {p.name}
                  <div className="sub">{p.type === 'factory' ? 'مصنع' : 'مورد'}{p.phone ? ` · ${p.phone}` : ''}</div>
                </div>
                <Pill tone={(balances.get(p.id) ?? 0) > 0 ? 'warn' : 'mute'}>{money(balances.get(p.id) ?? 0)}</Pill>
                <Link className="btn sm" href={`/suppliers/${p.id}`}>
                  كشف الحساب
                </Link>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div style={{ height: 16 }} />

      <Card title="فواتير الشراء">
        {invoices.length === 0 ? (
          <Empty title="مفيش فواتير شراء">سجّل أول فاتورة من الفورم فوق.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>الرقم</th>
                  <th>التاريخ</th>
                  <th>المورد</th>
                  <th>النوع</th>
                  <th className="n">سطور</th>
                  <th className="n">الإجمالي</th>
                  <th>الاستلام</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td data-label="الرقم" className="code">{inv.no}</td>
                    <td data-label="التاريخ" className="ltr">{dmy(inv.date)}</td>
                    <td data-label="المورد">{partyName.get(inv.party_id) ?? '—'}</td>
                    <td data-label="النوع">{inv.type === 'factory' ? 'بضاعة' : 'تغليف'}</td>
                    <td data-label="سطور" className="n">{(inv.invoice_lines ?? []).length}</td>
                    <td data-label="الإجمالي" className="n">{money(totalOf(inv))}</td>
                    <td data-label="الاستلام">
                      {inv.received_confirmed === false ? (
                        <Pill tone="bad">غير مؤكد</Pill>
                      ) : (
                        <Pill tone="ok">مستلمة</Pill>
                      )}
                    </td>
                    <td>
                      <Link className="btn sm" href={`/purchases/${inv.id}`}>
                        عرض
                      </Link>
                    </td>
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
