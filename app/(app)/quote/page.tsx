import { requireAuth } from '@/lib/auth';
import { todayCairo } from '@/lib/format';
import { loadCompany, loadParties, loadProducts } from '@/lib/data';
import QuoteBuilder, { type SavedQuote } from '@/components/QuoteBuilder';

export const dynamic = 'force-dynamic';

/**
 * بيان أسعار للعميل — the customer price statement, built from the prototype.
 * It saves itself as he types, so the page just hands it his products, customers
 * and the statements already saved.
 */
export default async function QuotePage() {
  const auth = await requireAuth();
  const db = auth.db;

  const [products, parties, company, quotesRes] = await Promise.all([
    loadProducts(db, auth.profile.role),
    loadParties(db, 'customer'),
    loadCompany(db),
    db
      .from('quotes')
      .select('id,no,date,valid_days,customer,lines,with_qty,discount,total,note,printed_at')
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  const saved = (quotesRes.data ?? []) as SavedQuote[];

  return (
    <QuoteBuilder
      products={products}
      parties={parties}
      company={company}
      today={todayCairo()}
      saved={saved}
      canPrice={auth.profile.role !== 'warehouse'}
    />
  );
}
