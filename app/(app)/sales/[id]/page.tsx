import { redirect } from 'next/navigation';
import InvoiceDetail from '@/components/InvoiceDetail';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Sales invoices only. A purchase from a supplier lives under /purchases. */
export default async function SaleInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const { data } = await auth.db.from('invoices').select('type').eq('id', id).maybeSingle();
  if (data && data.type !== 'sale') redirect(`/purchases/${id}`);
  return <InvoiceDetail id={id} />;
}

/** The browser tab says what the document is. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const { data } = await auth.db.from('invoices').select('no, type').eq('id', id).maybeSingle();
  if (!data) return { title: 'فاتورة · تارجت' };
  const kind = data.type === 'sale' ? 'فاتورة بيع' : 'فاتورة شراء';
  return { title: `${kind} ${data.no} · تارجت` };
}
