import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import seed from "@/data/seed.json";
import type { DB, Expense, Invoice, Order, Party, Payment, Product } from "@/lib/types";
import { TODAY } from "@/lib/format";

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

type Coll = Exclude<keyof DB, "settings">;
const KEY = "tg-db";
const load = (): DB => {
  const base = { orders: {}, adjustments: {}, vandays: {}, quotes: {}, ...structuredClone(seed) } as unknown as DB;
  try { const s = localStorage.getItem(KEY); if (s) return { ...base, ...JSON.parse(s) }; } catch { /* storage blocked: stay in memory */ }
  return base;
};

export interface Actions {
  /** insert or replace any record; id=null creates one */
  put<C extends Coll>(c: C, id: string | null, v: DB[C][string]): string;
  remove(c: Coll, id: string): void;
  reset(): void;
  saveInvoice(inv: Invoice, paid: number, id?: string): string;
  cycleStatus(id: string): void;
  cancelInvoice(id: string): void;
  addPayment(p: Omit<Payment, "date" | "createdAt"> & { date?: string }): void;
  addExpense(e: Omit<Expense, "createdAt">): void;
  setProduct(id: string, patch: Partial<Product>): void;
  addParty(p: Party): string;
  addOrder(o: Order): void;
  setOrder(id: string, patch: Partial<Order>): void;
}
interface Ctx { db: DB; act: Actions }
const C = createContext<Ctx>(null as never);
export const useDB = () => useContext(C);

export function DBProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(load);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* ignore */ } }, [db]);
  const act = useMemo<Actions>(() => {
    const up = (f: (d: DB) => DB) => setDb((d) => f(d));
    return {
      put(c, id, v) { const k = id ?? uid(c[0]); up((d) => ({ ...d, [c]: { ...d[c], [k]: v } })); return k; },
      remove(c, id) { up((d) => { const { [id]: _gone, ...rest } = d[c] as Record<string, unknown>; return { ...d, [c]: rest }; }); },
      reset() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } setDb(load()); },
      saveInvoice(inv, paid, id) {
        const key = id ?? uid("s");
        up((d) => {
          const kept = Object.fromEntries(Object.entries(d.payments).filter(([, y]) => !id || y.invoiceId !== id));
          const next: DB = { ...d, payments: kept, invoices: { ...d.invoices, [key]: { ...inv, createdAt: inv.createdAt ?? `${TODAY}T${new Date().toTimeString().slice(0, 5)}:00` } } };
          if (paid > 0 && inv.type === "sale")
            next.payments = { ...kept, [uid("py")]: { partyId: inv.partyId, date: inv.date, amount: paid, method: "كاش", invoiceId: key, vanId: inv.location !== "main" ? inv.location : undefined } };
          return next;
        });
        return key;
      },
      cycleStatus(id) {
        up((d) => {
          const i = d.invoices[id]; if (!i || i.status === "cancelled") return d;
          const nx = i.status === "new" ? "out" : i.status === "out" ? "delivered" : "new";
          return { ...d, invoices: { ...d.invoices, [id]: { ...i, status: nx } } };
        });
      },
      cancelInvoice(id) { up((d) => ({ ...d, invoices: { ...d.invoices, [id]: { ...d.invoices[id], status: "cancelled" } } })); },
      addPayment(p) { up((d) => ({ ...d, payments: { ...d.payments, [uid("py")]: { ...p, date: p.date ?? TODAY, createdAt: `${TODAY}T${new Date().toTimeString().slice(0, 5)}:00` } } })); },
      addExpense(e) { up((d) => ({ ...d, expenses: { ...d.expenses, [uid("e")]: { ...e, createdAt: `${TODAY}T12:00:00` } } })); },
      setProduct(id, patch) { up((d) => ({ ...d, products: { ...d.products, [id]: { ...d.products[id], ...patch } } })); },
      addOrder(o) { up((d) => ({ ...d, orders: { ...d.orders, [o.code]: o } })); },
      setOrder(id, patch) { up((d) => ({ ...d, orders: { ...d.orders, [id]: { ...d.orders[id], ...patch } } })); },
      addParty(p) { const id = uid("c"); up((d) => ({ ...d, parties: { ...d.parties, [id]: p } })); return id; },
    };
  }, []);
  return <C.Provider value={{ db, act }}>{children}</C.Provider>;
}
