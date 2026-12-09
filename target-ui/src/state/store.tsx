import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import seed from "@/data/seed.json";
import type { DB, Expense, Invoice, Order, Party, Payment, Product } from "@/lib/types";
import { TODAY } from "@/lib/format";

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

export interface Actions {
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
  const [db, setDb] = useState<DB>(() => ({ orders: {}, ...structuredClone(seed) }) as unknown as DB);
  const act = useMemo<Actions>(() => {
    const up = (f: (d: DB) => DB) => setDb((d) => f(d));
    return {
      saveInvoice(inv, paid, id) {
        const key = id ?? uid("s");
        up((d) => {
          const next: DB = { ...d, invoices: { ...d.invoices, [key]: { ...inv, createdAt: inv.createdAt ?? `${TODAY}T${new Date().toTimeString().slice(0, 5)}:00` } } };
          if (paid > 0 && inv.type === "sale")
            next.payments = { ...d.payments, [uid("py")]: { partyId: inv.partyId, date: inv.date, amount: paid, method: "كاش", invoiceId: key, vanId: inv.location !== "main" ? inv.location : undefined } };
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
