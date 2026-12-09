import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { InvoiceEditor } from "@/features/sales/InvoiceEditor";
import { PaymentModal } from "@/features/customers/PaymentModal";
import { ExpenseModal } from "@/features/expenses/ExpenseModal";

type D = { k: "invoice" | "payment" | "expense"; partyId?: string } | null;
interface Api { invoice(partyId?: string): void; payment(partyId?: string): void; expense(): void }
const C = createContext<Api>(null as never);
export const useDialogs = () => useContext(C);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [d, setD] = useState<D>(null);
  const close = () => setD(null);
  useEffect(() => { addEventListener("hashchange", close); return () => removeEventListener("hashchange", close); }, []);
  const api: Api = { invoice: (partyId) => setD({ k: "invoice", partyId }), payment: (partyId) => setD({ k: "payment", partyId }), expense: () => setD({ k: "expense" }) };
  return (
    <C.Provider value={api}>
      {children}
      {d?.k === "invoice" && <InvoiceEditor partyId={d.partyId} onClose={close} />}
      {d?.k === "payment" && <PaymentModal partyId={d.partyId} onClose={close} />}
      {d?.k === "expense" && <ExpenseModal onClose={close} />}
    </C.Provider>
  );
}
