import type { Db } from '@/lib/supabase/data';
import type { InvoiceLine, InvoiceRow } from '@/lib/types';

export type InvoiceWithLines = InvoiceRow & { invoice_lines: InvoiceLine[] };

/** Invoices with their lines in one round trip (PostgREST embedding). */
export async function loadInvoicesWithLines(
  db: Db,
  opts: { type?: InvoiceRow['type']; from?: string; to?: string; vanId?: string | null; limit?: number; status?: string[] } = {},
): Promise<InvoiceWithLines[]> {
  let q = db
    .from('invoices')
    .select('*, invoice_lines(*)')
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });
  if (opts.type) q = q.eq('type', opts.type);
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.vanId === null) q = q.is('van_id', null);
  else if (opts.vanId) q = q.eq('van_id', opts.vanId);
  if (opts.status?.length) q = q.in('status', opts.status);
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q;
  if (error) throw new Error('invoices: ' + error.message);
  return (data ?? []) as InvoiceWithLines[];
}

export type OpenRow = {
  party_id: string;
  invoice_id: string;
  no: string;
  date: string;
  due: string;
  total: number;
  rest: number;
};

export async function loadOpenAll(db: Db): Promise<OpenRow[]> {
  const { data, error } = await db.rpc('open_invoices_all');
  if (error) return [];
  return (data ?? []) as OpenRow[];
}
