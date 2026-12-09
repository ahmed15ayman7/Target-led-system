import { redirect } from 'next/navigation';
import InvoiceDetail from '@/components/InvoiceDetail';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** A purchase from a supplier: the money is a payable, the goods come into stock. */
export default async function PurchaseInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const { data } = await auth.db.from('invoices').select('type').eq('id', id).maybeSingle();
  if (data && data.type === 'sale') redirect(`/sales/${id}`);
  return <InvoiceDetail id={id} />;
}

/** The browser tab says purchase, not sale. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const { data } = await auth.db.from('invoices').select('no, type').eq('id', id).maybeSingle();
  if (!data) return { title: 'فاتورة شراء · تارجت' };
  const kind = data.type === 'sale' ? 'فاتورة بيع' : 'فاتورة شراء';
  return { title: `${kind} ${data.no} · تارجت` };
}
