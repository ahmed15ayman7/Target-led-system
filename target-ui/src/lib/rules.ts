/**
 * Pure business rules (docs/02-business-rules.md). Nothing here is stored:
 * stock and balances are always derived from movements, exactly like the SQL views.
 */
import type { DB, Invoice, Party, Product } from "./types.ts";
import { r2, TODAY, addDays } from "./format.ts";

export const live = (i: Invoice) => i.status !== "cancelled";
export const invSub = (i: Invoice) => r2(i.lines.reduce((s, l) => s + (l.total ?? l.qty * l.price), 0));
export const invNet = (i: Invoice) => r2(invSub(i) - (i.discount || 0));
export const invCartons = (i: Invoice) => i.lines.reduce((s, l) => s + (l.cartons || 0), 0);

export function unitCost(db: DB, p: Product) {
  const b = db.packaging[p.boxId], c = db.packaging[p.cartonId];
  return (p.factoryPrice || 0) + (b?.price || 0) + (c ? c.price / (p.perCarton || 1) : 0);
}
export const profitPerPiece = (db: DB, p: Product) => p.wholesalePrice - unitCost(db, p);
export const margin = (db: DB, p: Product) => { const c = unitCost(db, p); return c ? profitPerPiece(db, p) / c : 0; };

export const locations = (db: DB) => [{ id: "main", name: "المخزن الرئيسي" }, ...Object.entries(db.vans).filter(([, v]) => v.active).map(([id, v]) => ({ id, name: v.name }))];
export const locName = (db: DB, id?: string) => (id === "main" || !id ? "المخزن الرئيسي" : db.vans[id]?.name ?? id);

/** pieces of a product at a location */
export function stockAt(db: DB, loc: string, pid: string) {
  let n = loc === "main" ? db.products[pid]?.opening || 0 : 0;
  for (const i of Object.values(db.invoices)) {
    if (!live(i)) continue;
    const there = (i.location || "main") === loc;
    for (const l of i.lines) if (l.ref === pid) {
      if (i.type === "factory" && there) n += l.qty;
      if (i.type === "sale" && there) n -= l.qty;
    }
  }
  for (const t of Object.values(db.transfers)) for (const l of t.lines) if (l.ref === pid) {
    if (t.from === loc) n -= l.qty;
    if (t.to === loc) n += l.qty;
  }
  for (const a of Object.values(db.adjustments)) if (a.kind === "product" && a.ref === pid && a.loc === loc) n += a.delta;
  return n;
}
export const stockTotal = (db: DB, pid: string) => locations(db).reduce((s, l) => s + stockAt(db, l.id, pid), 0);

/** pieces of packaging (box = pieces, carton = cartons) */
export function packagingStock(db: DB, kid: string) {
  let n = db.packaging[kid]?.opening || 0;
  for (const i of Object.values(db.invoices)) {
    if (!live(i)) continue;
    for (const l of i.lines) {
      if (i.type === "pack" && l.ref === kid) n += l.qty;
      if (i.type === "factory") {
        const p = db.products[l.ref]; if (!p) continue;
        if (p.boxId === kid) n -= l.qty;
        if (p.cartonId === kid) n -= l.cartons || Math.ceil(l.qty / (p.perCarton || 1));
      }
    }
  }
  for (const a of Object.values(db.adjustments)) if (a.kind === "pack" && a.ref === kid) n += a.delta;
  return n;
}

export function partyBalance(db: DB, id: string) {
  const p = db.parties[id]; if (!p) return 0;
  let b = p.opening || 0;
  for (const i of Object.values(db.invoices)) {
    if (!live(i) || i.partyId !== id) continue;
    b += invNet(i);
  }
  for (const y of Object.values(db.payments)) if (y.partyId === id) b -= y.amount;
  return r2(b);
}

export interface OpenInv { id: string; inv: Invoice; remaining: number; due: string; overdue: boolean }
export const dueOf = (db: DB, i: Invoice) =>
  i.dueDate || (i.payType === "credit" ? addDays(i.date, db.parties[i.partyId]?.creditDays ?? 15) : i.date);

/** FIFO: payments cover the opening balance first, then invoices oldest → newest. */
export function openInvoices(db: DB, partyId: string): OpenInv[] {
  const p = db.parties[partyId]; if (!p) return [];
  let paid = Object.values(db.payments).filter((y) => y.partyId === partyId).reduce((s, y) => s + y.amount, 0);
  if (p.opening < 0) paid += -p.opening;
  if (p.opening > 0) paid -= Math.min(paid, p.opening);
  const sales = Object.entries(db.invoices)
    .filter(([, i]) => i.type === "sale" && live(i) && i.partyId === partyId)
    .sort(([, a], [, b]) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
  const out: OpenInv[] = [];
  for (const [id, inv] of sales) {
    const net = invNet(inv), cover = Math.min(paid, net); paid -= cover;
    const remaining = r2(net - cover);
    if (remaining > 0.009) { const due = dueOf(db, inv); out.push({ id, inv, remaining, due, overdue: due < TODAY }); }
  }
  return out;
}
export const customers = (db: DB) => Object.entries(db.parties).filter(([, p]) => p.type === "customer");
export const lastDealing = (db: DB, id: string) => {
  const ds = [...Object.values(db.invoices).filter((i) => i.partyId === id && live(i)).map((i) => i.date), ...Object.values(db.payments).filter((y) => y.partyId === id).map((y) => y.date)];
  return ds.sort().pop();
};

export interface DayData { sales: number; cash: number; credit: number; collected: number; expenses: number; netCash: number; invoices: number; cost: number }
export function dayData(db: DB, from: string, to = from): DayData {
  const inR = (d: string) => d >= from && d <= to;
  const sales = Object.values(db.invoices).filter((i) => i.type === "sale" && live(i) && inR(i.date));
  const cash = r2(sales.filter((i) => i.payType !== "credit").reduce((s, i) => s + invNet(i), 0));
  const total = r2(sales.reduce((s, i) => s + invNet(i), 0));
  const collected = r2(Object.values(db.payments).filter((y) => db.parties[y.partyId]?.type === "customer" && inR(y.date)).reduce((s, y) => s + y.amount, 0));
  const expenses = r2(Object.values(db.expenses).filter((e) => inR(e.date)).reduce((s, e) => s + e.amount, 0));
  const cost = r2(sales.reduce((s, i) => s + i.lines.reduce((a, l) => a + l.qty * unitCost(db, db.products[l.ref] ?? ({} as Product)), 0), 0));
  return { sales: total, cash, credit: r2(total - cash), collected, expenses, netCash: r2(collected - expenses), invoices: sales.length, cost };
}

export const nextNo = (db: DB, type: Invoice["type"]) => {
  const pre = { sale: "S", factory: "F", pack: "K" }[type];
  const max = Object.values(db.invoices).filter((i) => i.type === type).reduce((m, i) => Math.max(m, parseInt(i.no.split("-")[1]) || 0), 0);
  return `${pre}-${String(max + 1).padStart(4, "0")}`;
};

/** Pre-save checks for a sale: `block` stops the save, `warn` only warns. */
export function checkSale(db: DB, inv: Invoice, party?: Party) {
  const block: string[] = [], warn: string[] = [];
  if (inv.payType === "credit" && !party?.credit) block.push("العميل ده مش مسموح له بالآجل. اتأكد من ملفه الأول.");
  for (const l of inv.lines) {
    const av = stockAt(db, inv.location || "main", l.ref);
    if (l.qty > av) warn.push(`${l.name}: المطلوب ${l.qty} والمتاح ${av} في ${locName(db, inv.location)}`);
  }
  if (party && inv.payType === "credit" && party.creditLimit) {
    const after = partyBalance(db, inv.partyId) + invNet(inv);
    if (after > party.creditLimit) warn.push(`الرصيد بعد الفاتورة (${Math.round(after)}) هيعدّي حد الآجل (${party.creditLimit}).`);
  }
  if (party && openInvoices(db, inv.partyId).some((o) => o.overdue)) warn.push("العميل عليه فواتير متأخرة.");
  return { block, warn };
}
