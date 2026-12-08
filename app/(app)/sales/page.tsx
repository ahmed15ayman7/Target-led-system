import { requireAuth } from '@/lib/auth';
import { todayCairo } from '@/lib/format';
import { loadPackaging, loadParties, loadProducts, loadStock, loadVans } from '@/lib/data';
import { loadInvoicesWithLines, loadOpenAll } from '@/lib/data-extra';
import { invoiceTotal } from '@/lib/rules';
import SalesView, { type SaleRow } from './SalesView';

export const dynamic = 'force-dynamic';

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const auth = await requireAuth();
  const db = auth.db;
  const { filter } = await searchParams;
  const today = todayCairo();

  const [products, packaging, parties, allVans, stock, invoices, open] = await Promise.all([
    loadProducts(db, auth.profile.role),
    loadPackaging(db),
    loadParties(db, 'customer'),
    loadVans(db, true),
    loadStock(db),
    loadInvoicesWithLines(db, { type: 'sale', limit: 300 }),
    loadOpenAll(db),
  ]);

  const vans = auth.profile.role === 'driver'
    ? allVans.filter((v) => v.id === auth.profile.van_id)
    : allVans;

  const rows: SaleRow[] = invoices.map((i) => ({
    ...i,
    cartons: (i.invoice_lines ?? []).reduce((s, l) => s + Number(l.cartons || 0), 0),
    total: invoiceTotal(i, i.invoice_lines ?? []),
  }));

  const overdueByParty: Record<string, number> = {};
  for (const o of open) {
    if (o.due < today) overdueByParty[o.party_id] = (overdueByParty[o.party_id] ?? 0) + 1;
  }

  const stockMap: Record<string, number> = {};
  for (const s of stock) stockMap[`${s.van_id ?? 'main'}:${s.product_id}`] = Number(s.qty);

  return (
    <SalesView
      role={auth.profile.role}
      rows={rows}
      products={products}
      packaging={packaging}
      parties={parties}
      vans={vans}
      stock={stockMap}
      today={today}
      overdueByParty={overdueByParty}
      initialFilter={filter ?? 'all'}
    />
  );
}
