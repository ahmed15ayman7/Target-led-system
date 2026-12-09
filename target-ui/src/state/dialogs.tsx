import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { InvoiceEditor } from "@/features/sales/InvoiceEditor";
import { PaymentModal } from "@/features/customers/PaymentModal";
import { ExpenseModal } from "@/features/expenses/ExpenseModal";

export interface Prefill { orderId: string; lines: { ref: string; cartons: number }[] }
type D = { k: "invoice" | "payment" | "expense"; partyId?: string; prefill?: Prefill } | null;
interface Api { invoice(partyId?: string, prefill?: Prefill): void; payment(partyId?: string): void; expense(): void }
const C = createContext<Api>(null as never);
export const useDialogs = () => useContext(C);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [d, setD] = useState<D>(null);
  const close = () => setD(null);
  useEffect(() => { addEventListener("hashchange", close); return () => removeEventListener("hashchange", close); }, []);
  const api: Api = { invoice: (partyId, prefill) => setD({ k: "invoice", partyId, prefill }), payment: (partyId) => setD({ k: "payment", partyId }), expense: () => setD({ k: "expense" }) };
  return (
    <C.Provider value={api}>
      {children}
      {d?.k === "invoice" && <InvoiceEditor partyId={d.partyId} prefill={d.prefill} onClose={close} />}
      {d?.k === "payment" && <PaymentModal partyId={d.partyId} onClose={close} />}
      {d?.k === "expense" && <ExpenseModal onClose={close} />}
    </C.Provider>
  );
}
