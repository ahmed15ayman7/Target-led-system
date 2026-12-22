'use server';

import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/auth';
import { toE164 } from '@/lib/format';
import { createUser, setPassword } from '@/lib/auth-admin';
import type { Role } from '@/lib/types';

export type ActionResult = { ok: boolean; error?: string; id?: string; no?: string };

function fail(e: unknown): ActionResult {
  const raw = e instanceof Error ? e.message : String(e);
  let message = raw;
  if (/row-level security|permission denied|violates row-level/i.test(raw)) {
    message = 'مش مسموح لك تعمل الحركة دي.';
  } else if (/duplicate key/i.test(raw)) {
    message = 'الرقم مستخدم بالفعل، جرّب رقم تاني.';
  }
  return { ok: false, error: message };
}

function done(paths: string[], id?: string): ActionResult {
  for (const p of paths) revalidatePath(p);
  return { ok: true, id };
}

/** Writes that must land as one unit go through the Postgres functions in
 *  supabase/migrations/0003_write_functions.sql. */
const JSONB_FNS = new Set([
  'save_sale_invoice', 'save_purchase_invoice', 'save_transfer', 'save_van_day', 'save_quote',
  'set_product_price', 'receive_invoice_lines', 'save_expense', 'save_payment',
  'save_cash_opening', 'save_cash_move',
]);

async function rpc(fn: string, payload: Record<string, unknown>) {
  const auth = await requireAuth();
  const body = JSONB_FNS.has(fn) ? { p: payload } : payload;
  const { data, error } = await auth.db.rpc(fn, body);
  if (error) throw new Error(error.message);
  return data as string | null;
}

// ------------------------------------------------------------------ sales
export async function saveSale(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const id = await rpc('save_sale_invoice', payload);
    return done(['/sales', '/purchases', '/home', '/day', '/customers', '/credit', '/stock', '/vans', '/orders'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

export async function setInvoiceStatus(id: string, status: 'new' | 'out' | 'delivered'): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('invoices').update({ status }).eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/sales', '/home', '/day', '/vans']);
  } catch (e) {
    return fail(e);
  }
}

export async function setInvoiceCancelled(id: string, cancelled: boolean): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('invoices').update({ status: cancelled ? 'cancelled' : 'new' }).eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/sales', '/purchases', '/home', '/day', '/customers', '/credit', '/stock', '/vans', '/suppliers']);
  } catch (e) {
    return fail(e);
  }
}

/** Confirm that a purchase's goods arrived, or reverse that. Stock follows the flag,
 *  so pressing twice posts nothing twice (0018). */
export async function setInvoiceReceipt(id: string, confirmed: boolean): Promise<ActionResult> {
  try {
    await requireAuth();
    await rpc(confirmed ? 'confirm_purchase_receipt' : 'unconfirm_purchase_receipt', { p_invoice: id });
    return done(['/suppliers', '/purchases', '/stock', '/home', '/day', '/products']);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteInvoice(id: string): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    if (auth.profile.role !== 'owner') throw new Error('الحذف للمالك بس.');
    const { error } = await auth.db.from('invoices').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/sales', '/purchases', '/home', '/day', '/customers', '/credit', '/stock', '/suppliers']);
  } catch (e) {
    return fail(e);
  }
}

export async function savePurchase(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const id = await rpc('save_purchase_invoice', payload);
    return done(['/suppliers', '/purchases', '/stock', '/home', '/day', '/products'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

/** رصيد الخزنة الافتتاحي: تاريخ البداية والمبلغ اللي كان في الدرج. المالك بس،
 *  وكل تعديل بيتسجل بسطر تدقيق (0024). */
export async function saveCashOpening(payload: {
  id?: string;
  date: string;
  amount: number;
  note?: string | null;
  reason?: string | null;
}): Promise<ActionResult> {
  try {
    const id = await rpc('save_cash_opening', { ...payload });
    return done(['/cash', '/home', '/day'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

/** فلوس المالك: رأس مال دخل الخزنة أو سحب شخصي خرج منها. مش مصروف ومش بتحسب في الربح. */
export async function saveCashMove(payload: {
  id?: string;
  date: string;
  kind: 'capital_in' | 'withdrawal';
  amount: number;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    const id = await rpc('save_cash_move', { ...payload });
    return done(['/cash', '/home', '/day'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

export async function cancelCashMove(id: string): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.rpc('cancel_cash_move', { p_move: id });
    if (error) throw new Error(error.message);
    return done(['/cash', '/home', '/day']);
  } catch (e) {
    return fail(e);
  }
}

// --------------------------------------------------------------- payments
/** New or edited payment. Goes through save_payment so the change lands with its
 *  audit row (who changed what, before and after) in the same transaction (0023).
 *  An edit keeps the payment's id: nothing is deleted and re-created. */
export async function savePayment(payload: {
  id?: string;
  party_id: string;
  date: string;
  amount: number;
  method: string;
  van_id?: string | null;
  invoice_id?: string | null;
  note?: string | null;
  reference?: string | null;
  reason?: string | null;
}): Promise<ActionResult> {
  try {
    const id = await rpc('save_payment', { ...payload });
    return done([
      '/customers',
      `/customers/${payload.party_id}`,
      '/credit',
      '/home',
      '/day',
      '/suppliers',
      '/purchases',
      '/sales',
      '/vans',
    ]);
  } catch (e) {
    return fail(e);
  }
}

/** Deleting a payment keeps its full row in payment_edits, so a removed collection
 *  is still explainable afterwards (0023). */
export async function deletePayment(id: string, reason?: string | null): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.rpc('delete_payment', { p_payment: id, p_reason: reason ?? null });
    if (error) throw new Error(error.message);
    return done(['/customers', '/credit', '/home', '/day', '/suppliers', '/sales', '/purchases']);
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- parties
export async function saveParty(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const row: Record<string, unknown> = {
      name: payload.name,
      shop: payload.shop || null,
      activity: payload.activity || null,
      phone: payload.phone ? toE164(String(payload.phone)) : null,
      phone2: payload.phone2 ? toE164(String(payload.phone2)) : null,
      area: payload.area || null,
      address: payload.address || null,
      landmark: payload.landmark || null,
      map_url: payload.map_url || null,
      note: payload.note || null,
      type: payload.type || 'customer',
    };
    if (auth.profile.role === 'owner' || auth.profile.role === 'accountant') {
      row.credit_allowed = Boolean(payload.credit_allowed);
      row.credit_limit = Number(payload.credit_limit ?? 0);
      row.credit_days = Number(payload.credit_days ?? 0);
    }
    const id = payload.id as string | undefined;
    if (id) {
      const { error } = await auth.db.from('parties').update(row).eq('id', id);
      if (error) throw new Error(error.message);
      return done(['/customers', `/customers/${id}`, '/credit', '/suppliers'], id);
    }
    const { data, error } = await auth.db.from('parties').insert(row).select('id').single();
    if (error) throw new Error(error.message);
    return done(['/customers', '/credit', '/suppliers'], data?.id);
  } catch (e) {
    return fail(e);
  }
}

export async function setPartyActive(id: string, active: boolean): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('parties').update({ active }).eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/customers', `/customers/${id}`]);
  } catch (e) {
    return fail(e);
  }
}

// --------------------------------------------------------------- expenses
/** New or edited expense. Goes through save_expense so the change lands with its
 *  audit row (who changed what, before and after) in the same transaction. */
export async function saveExpense(payload: {
  id?: string;
  date: string;
  category: string;
  amount: number;
  van_id?: string | null;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    const id = await rpc('save_expense', { ...payload });
    return done(['/expenses', '/home', '/day', '/vans'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

/** A delete keeps the row and marks it cancelled: the month total drops it, but the
 *  page still shows what was removed, by whom and why. */
export async function cancelExpense(id: string, reason?: string | null): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.rpc('cancel_expense', { p_expense: id, p_reason: reason ?? null });
    if (error) throw new Error(error.message);
    return done(['/expenses', '/home', '/day', '/vans']);
  } catch (e) {
    return fail(e);
  }
}

export async function restoreExpense(id: string): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.rpc('restore_expense', { p_expense: id });
    if (error) throw new Error(error.message);
    return done(['/expenses', '/home', '/day', '/vans']);
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------- vans
export async function saveTransfer(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const id = await rpc('save_transfer', payload);
    return done(['/vans', '/stock', '/day'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

export async function saveVanDay(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    await rpc('save_van_day', payload);
    return done(['/vans', '/day']);
  } catch (e) {
    return fail(e);
  }
}

export async function saveVanLog(payload: {
  id?: string;
  van_id: string;
  date: string;
  time: string;
  kind: string;
  party_id?: string | null;
  place?: string | null;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const row = {
      van_id: payload.van_id,
      date: payload.date,
      time: payload.time,
      kind: payload.kind,
      party_id: payload.party_id || null,
      place: payload.place || null,
      note: payload.note || null,
    };
    const res = payload.id
      ? await auth.db.from('van_log').update(row).eq('id', payload.id)
      : await auth.db.from('van_log').insert(row);
    if (res.error) throw new Error(res.error.message);
    return done(['/vans', '/day']);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteVanLog(id: string): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('van_log').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/vans', '/day']);
  } catch (e) {
    return fail(e);
  }
}

/** Factory price per piece, typed straight into the price list. */
export async function setFactoryPrice(payload: { product_id: string; price: number }): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    if (auth.profile.role !== 'owner' && auth.profile.role !== 'accountant') {
      return { ok: false, error: 'مش مسموح لك تعدّل سعر المصنع.' };
    }
    const { error } = await auth.db.rpc('set_factory_price', {
      p: { product_id: payload.product_id, price: payload.price },
    });
    if (error) throw new Error(error.message);
    return done(['/products', '/home', '/day', '/stock']);
  } catch (e) {
    return fail(e);
  }
}

/** The packaging cost behind a product's box or carton. Shared by every product
 *  that uses that packaging item, so this moves all of them at once. */
export async function setPackagingPrice(payload: {
  packaging_id: string;
  price: number;
}): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    if (auth.profile.role !== 'owner' && auth.profile.role !== 'accountant') {
      return { ok: false, error: 'مش مسموح لك تعدّل سعر التغليف.' };
    }
    const { error } = await auth.db.rpc('set_packaging_price', {
      p: { packaging_id: payload.packaging_id, price: payload.price },
    });
    if (error) throw new Error(error.message);
    return done(['/products', '/stock', '/home', '/day']);
  } catch (e) {
    return fail(e);
  }
}

/** Stock count: writes the difference as an adjustment (rules §3). */
export async function saveCount(payload: {
  kind: 'product' | 'pack';
  product_id?: string | null;
  packaging_id?: string | null;
  van_id?: string | null;
  delta: number;
  note?: string;
  date: string;
}): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    if (!payload.delta) return { ok: true };
    const { error } = await auth.db.from('adjustments').insert({
      kind: payload.kind,
      product_id: payload.product_id ?? null,
      packaging_id: payload.packaging_id ?? null,
      van_id: payload.van_id ?? null,
      delta: payload.delta,
      note: payload.note || 'جرد',
      date: payload.date,
    });
    if (error) throw new Error(error.message);
    return done(['/stock', '/vans', '/home', '/day']);
  } catch (e) {
    return fail(e);
  }
}

// --------------------------------------------------------------- products
/** The next pNN code, so a new item never waits on someone inventing one. */
async function nextProductCode(db: Awaited<ReturnType<typeof requireAuth>>['db']): Promise<string> {
  const { data } = await db.from('products').select('code');
  const rows = (data ?? []) as { code: string | null }[];
  const nums = rows
    .map((r) => /^([a-zA-Z]*)(\d+)$/.exec(String(r.code ?? '')))
    .filter(Boolean)
    .map((m) => Number(m![2]));
  const prefix = 'p';
  return prefix + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0');
}

export async function saveProduct(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const id = payload.id as string | undefined;
    const name = String(payload.name ?? '').trim();
    const perCarton = Number(payload.per_carton || 0);
    if (!name) return { ok: false, error: 'اكتب اسم الصنف.' };
    if (!(perCarton > 0)) return { ok: false, error: 'اكتب عدد القطع في الكرتونة.' };
    const row: Record<string, unknown> = {
      name,
      group: payload.group || 'lamp',
      per_carton: perCarton,
      factory_price: Number(payload.factory_price || 0),
      box_id: payload.box_id || null,
      carton_id: payload.carton_id || null,
      min_stock: Number(payload.min_stock || 0),
      in_store: Boolean(payload.in_store),
      active: payload.active === undefined ? true : Boolean(payload.active),
    };
    if (payload.wholesale_price !== undefined) {
      const price = Number(payload.wholesale_price || 0);
      // An item created with no selling price is sellable at zero by mistake in the
      // sale form, so a new item has to carry one.
      if (!(price > 0)) return { ok: false, error: 'سعر الجملة مطلوب، مش ينفع يتسجل صفر.' };
      row.wholesale_price = price;
      // A price typed by hand in the app is a confirmed price.
      row.wholesale_price_confirmed = true;
    } else if (!id) {
      return { ok: false, error: 'سعر الجملة مطلوب، مش ينفع يتسجل صفر.' };
    }
    if (id) {
      const { error } = await auth.db.from('products').update(row).eq('id', id);
      if (error) throw new Error(error.message);
      return done(['/products', '/stock', '/store', '/sales'], id);
    }
    const code = String(payload.code ?? '').trim() || (await nextProductCode(auth.db));
    const { data, error } = await auth.db.from('products').insert({ ...row, id: code, code }).select('id').single();
    if (error) throw new Error(error.message);
    return done(['/products', '/stock'], data?.id);
  } catch (e) {
    return fail(e);
  }
}

export async function savePackaging(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const id = payload.id as string | undefined;
    const row: Record<string, unknown> = {
      name: payload.name,
      kind: payload.kind || 'box',
      price: Number(payload.price || 0),
      min_stock: Number(payload.min_stock || 0),
    };
    if (id) {
      const { error } = await auth.db.from('packaging').update(row).eq('id', id);
      if (error) throw new Error(error.message);
      return done(['/products', '/stock', '/suppliers'], id);
    }
    const { data, error } = await auth.db
      .from('packaging')
      .insert({ ...row, id: payload.code, code: payload.code })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return done(['/products', '/stock'], data?.id);
  } catch (e) {
    return fail(e);
  }
}

// ----------------------------------------------------------------- orders
export async function setOrderStatus(id: string, status: 'new' | 'converted' | 'cancelled'): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('store_orders').update({ status }).eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/orders', '/home']);
  } catch (e) {
    return fail(e);
  }
}

// ----------------------------------------------------------------- quotes
export async function saveQuote(payload: Record<string, unknown>): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { data, error } = await auth.db.rpc('save_quote', { p: payload });
    if (error) throw new Error(error.message);
    const id = data as string;
    // the screen prints the number, so hand it back with the save
    const row = await auth.db.from('quotes').select('no').eq('id', id).maybeSingle();
    const no = (row.data as { no?: string } | null)?.no;
    return { ...done(['/quote'], id), no };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteQuote(id: string): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('quotes').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return done(['/quote']);
  } catch (e) {
    return fail(e);
  }
}

// --------------------------------------------------------------- settings
export async function saveCompany(value: { phone: string; address: string; terms: string }): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const { error } = await auth.db.from('settings').upsert({ key: 'company', value });
    if (error) throw new Error(error.message);
    return done(['/quote', '/sales']);
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ users
export async function adminCreateUser(payload: {
  phone: string;
  password: string;
  full_name: string;
  role: Role;
  van_id: string | null;
}): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    const id = await createUser(auth, { ...payload, phone: toE164(payload.phone) });
    return done(['/users'], id);
  } catch (e) {
    return fail(e);
  }
}

export async function adminSetPassword(payload: { id: string; phone: string; password: string }): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    await setPassword(auth, payload.id, payload.phone, payload.password);
    return done(['/users']);
  } catch (e) {
    return fail(e);
  }
}

export async function adminUpdateProfile(payload: {
  id: string;
  full_name: string;
  role: Role;
  van_id: string | null;
  active: boolean;
}): Promise<ActionResult> {
  try {
    const auth = await requireAuth();
    if (auth.profile.role !== 'owner') throw new Error('المالك بس اللي يعدّل المستخدمين.');
    const { error } = await auth.db
      .from('profiles')
      .update({ full_name: payload.full_name, role: payload.role, van_id: payload.van_id, active: payload.active })
      .eq('id', payload.id);
    if (error) throw new Error(error.message);
    return done(['/users']);
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ prices
/** A price change is a new dated row, never an overwrite: the previous price
 *  stays in product_prices as history. */
export async function setProductPrice(payload: {
  product_id: string;
  price: number;
  confirmed: boolean;
  source?: string;
}): Promise<ActionResult> {
  try {
    const id = await rpc('set_product_price', { ...payload });
    return done(['/products', '/home', '/stock'], id ?? undefined);
  } catch (e) {
    return fail(e);
  }
}

/** Received quantities for an invoice booked without them (F-0001). */
export async function receiveInvoiceLines(payload: {
  invoice_id: string;
  lines: { line_id: string; received_qty: number }[];
}): Promise<ActionResult> {
  try {
    const ok = await rpc('receive_invoice_lines', payload);
    return done(['/suppliers', '/stock', '/home'], ok ? String(ok) : undefined);
  } catch (e) {
    return fail(e);
  }
}
