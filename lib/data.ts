import { clockCairo } from '@/lib/format';
import type { Db } from '@/lib/supabase/data';
import type {
  Expense, InvoiceLine, InvoiceRow, Packaging, Party, Payment, PaymentMethod, Product, Role,
  StoreOrder, Van, VanDay, VanLog, ProductCost } from '@/lib/types';

/** Thin, typed loaders. Every one runs with the signed-in user's token, so RLS
 *  decides what comes back; nothing here filters by role on its own. */

type Res<T> = { data: T | null; error: { message: string } | null };

function ok<T>(res: Res<T>, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return (res.data ?? []) as T;
}

export async function loadProducts(db: Db, role: Role): Promise<Product[]> {
  const q = role === 'driver' ? db.from('products_public') : db.from('products');
  // catalogue order first (0013), code as the tie-break; products with no position go last
  const rows = ok<Product[]>(
    await q.select('*').order('sort_order', { nullsFirst: false }).order('code'),
    'products',
  );
  return rows.map((p) => ({
    ...p,
    // products_public has no cost columns; drivers never see them.
    factory_price: Number((p as Product).factory_price ?? 0),
    wholesale_price: Number(p.wholesale_price ?? 0),
    per_carton: Number(p.per_carton ?? 1),
  }));
}

/** Packaging cost per piece and per carton, plus the unit cost, from the database view. */
export async function loadProductCosts(db: Db): Promise<Record<string, ProductCost>> {
  const rows = ok<ProductCost[]>(await db.from('v_product_cost').select('*'), 'v_product_cost');
  const map: Record<string, ProductCost> = {};
  for (const r of rows) {
    map[r.product_id] = {
      ...r,
      pack_cost_piece: r.pack_cost_piece === null ? null : Number(r.pack_cost_piece),
      pack_cost_carton: r.pack_cost_carton === null ? null : Number(r.pack_cost_carton),
      pack_cost: r.pack_cost === null ? null : Number(r.pack_cost),
      unit_cost: r.unit_cost === null ? null : Number(r.unit_cost),
      wholesale_price: Number(r.wholesale_price ?? 0),
      profit_pct: r.profit_pct === null ? null : Number(r.profit_pct),
      profit_piece: r.profit_piece === null ? null : Number(r.profit_piece),
      carton_price: r.carton_price === null ? null : Number(r.carton_price),
    };
  }
  return map;
}

export async function loadPackaging(db: Db): Promise<Packaging[]> {
  return ok<Packaging[]>(await db.from('packaging').select('*').order('code'), 'packaging');
}

/** When the newest price change on record was made, as Cairo wall-clock, for the price list header. */
export async function loadLastPriceChange(db: Db): Promise<string | null> {
  const rows = ok<{ created_at: string }[]>(
    await db.from('product_prices').select('created_at').order('created_at', { ascending: false }).limit(1),
    'product_prices',
  );
  const iso = rows[0]?.created_at;
  return iso ? clockCairo(iso) : null;
}

export async function loadVans(db: Db, onlyActive = false): Promise<Van[]> {
  let q = db.from('vans').select('*').order('created_at');
  if (onlyActive) q = q.eq('active', true);
  return ok<Van[]>(await q, 'vans');
}

export async function loadParties(db: Db, type?: Party['type']): Promise<Party[]> {
  let q = db.from('parties').select('*').order('name');
  if (type) q = q.eq('type', type);
  return ok<Party[]>(await q, 'parties');
}

export async function loadInvoices(
  db: Db,
  opts: { type?: InvoiceRow['type']; from?: string; to?: string; vanId?: string | null; limit?: number } = {},
): Promise<InvoiceRow[]> {
  let q = db.from('invoices').select('*').order('date', { ascending: false }).order('created_at', { ascending: false });
  if (opts.type) q = q.eq('type', opts.type);
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.vanId === null) q = q.is('van_id', null);
  else if (opts.vanId) q = q.eq('van_id', opts.vanId);
  if (opts.limit) q = q.limit(opts.limit);
  return ok<InvoiceRow[]>(await q, 'invoices');
}

export async function loadLines(db: Db, invoiceIds: string[]): Promise<InvoiceLine[]> {
  if (!invoiceIds.length) return [];
  return ok<InvoiceLine[]>(
    await db.from('invoice_lines').select('*').in('invoice_id', invoiceIds),
    'invoice_lines',
  );
}

export async function loadPayments(
  db: Db,
  opts: { from?: string; to?: string; vanId?: string | null; partyId?: string } = {},
): Promise<Payment[]> {
  let q = db.from('payments').select('*').order('date', { ascending: false });
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.vanId === null) q = q.is('van_id', null);
  else if (opts.vanId) q = q.eq('van_id', opts.vanId);
  if (opts.partyId) q = q.eq('party_id', opts.partyId);
  return ok<Payment[]>(await q, 'payments');
}

export async function loadExpenses(
  db: Db,
  opts: { from?: string; to?: string; vanId?: string | null; includeCancelled?: boolean } = {},
): Promise<Expense[]> {
  let q = db.from('expenses').select('*').order('date', { ascending: false });
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.vanId === null) q = q.is('van_id', null);
  else if (opts.vanId) q = q.eq('van_id', opts.vanId);
  const rows = await ok<Expense[]>(await q, 'expenses');
  // a cancelled expense keeps its row so the month stays explainable, but it is not
  // spending any more: only the expenses screen asks to see them
  return opts.includeCancelled ? rows : rows.filter((e) => !e.cancelled_at);
}

export type StockRow = { product_id: string; van_id: string | null; qty: number };

export async function loadStock(db: Db): Promise<StockRow[]> {
  return ok<StockRow[]>(await db.from('v_product_stock').select('*'), 'v_product_stock');
}

export async function loadPackStock(db: Db): Promise<{ packaging_id: string; qty: number }[]> {
  return ok(await db.from('v_packaging_stock').select('*'), 'v_packaging_stock');
}

export type BalanceRow = { party_id: string; balance: number; last_deal: string | null };

export async function loadBalances(db: Db): Promise<BalanceRow[]> {
  return ok<BalanceRow[]>(await db.from('v_party_balance').select('*'), 'v_party_balance');
}

export type InvoiceTotalRow = {
  invoice_id: string;
  subtotal: number;
  total: number;
  cartons: number;
  pieces: number;
};

export async function loadInvoiceTotals(db: Db, invoiceIds?: string[]): Promise<Map<string, InvoiceTotalRow>> {
  let q = db.from('v_invoice_totals').select('*');
  if (invoiceIds?.length) q = q.in('invoice_id', invoiceIds);
  const rows = ok<InvoiceTotalRow[]>(await q, 'v_invoice_totals');
  return new Map(rows.map((r) => [r.invoice_id, r]));
}

export async function loadCompany(db: Db): Promise<{
  phone: string; address: string; terms: string; legal_name: string;
}> {
  const res = await db.from('settings').select('value').eq('key', 'company').maybeSingle();
  const value = (res.data?.value ?? {}) as Partial<{
    phone: string; address: string; terms: string; legal_name: string;
  }>;
  return {
    phone: value.phone ?? '',
    address: value.address ?? '',
    terms: value.terms ?? '',
    legal_name: value.legal_name ?? '',
  };
}

/** The transfer numbers a supplier wants money sent to, in his own order. */
export async function loadPartyPaymentMethods(db: Db, partyId: string): Promise<PaymentMethod[]> {
  return ok<PaymentMethod[]>(
    await db.from('party_payment_methods').select('*').eq('party_id', partyId).order('sort_order'),
    'party_payment_methods',
  );
}

export async function loadStoreOrders(db: Db, status?: StoreOrder['status']): Promise<StoreOrder[]> {
  let q = db.from('store_orders').select('*').order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  return ok<StoreOrder[]>(await q, 'store_orders');
}

export async function loadVanLog(db: Db, date: string, vanId?: string): Promise<VanLog[]> {
  let q = db.from('van_log').select('*').eq('date', date).order('time');
  if (vanId) q = q.eq('van_id', vanId);
  return ok<VanLog[]>(await q, 'van_log');
}

export async function loadVanDay(db: Db, date: string, vanId: string): Promise<VanDay | null> {
  const res = await db.from('van_days').select('*').eq('date', date).eq('van_id', vanId).maybeSingle();
  return (res.data as VanDay | null) ?? null;
}

export async function loadTransfers(db: Db, opts: { from?: string; to?: string; vanId?: string } = {}) {
  let q = db.from('transfers').select('*, transfer_lines(*)').order('date', { ascending: false });
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.vanId) q = q.or(`from_van_id.eq.${opts.vanId},to_van_id.eq.${opts.vanId}`);
  return ok<any[]>(await q, 'transfers');
}

export async function loadOpenInvoices(db: Db, partyId: string) {
  const { data, error } = await db.rpc('open_invoices', { p_party: partyId });
  if (error) return [];
  return (data ?? []) as { invoice_id: string; no: string; date: string; due: string; total: number; rest: number }[];
}

export async function loadProfiles(db: Db) {
  return ok<{ id: string; full_name: string; phone: string; role: Role; van_id: string | null; active: boolean }[]>(
    await db.from('profiles').select('*').order('full_name'),
    'profiles',
  );
}
