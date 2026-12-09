import { Printer } from "lucide-react";
import { Button, Modal, Table, Td, Th } from "@/components/ui";
import { useDB } from "@/state/store";
import { dmy, money, r2 } from "@/lib/format";
import { invNet, live } from "@/lib/rules";

/** Statement: opening, then invoices (+) and payments (−) by date with a running balance (docs/02 §7). */
export function LedgerModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { db } = useDB();
  const p = db.parties[id];
  const rows = [
    ...Object.values(db.invoices).filter((i) => i.partyId === id && live(i)).map((i) => ({ d: i.date, t: `فاتورة ${i.no}`, amt: invNet(i) })),
    ...Object.values(db.payments).filter((y) => y.partyId === id).map((y) => ({ d: y.date, t: `دفعة (${y.method})`, amt: -y.amount })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  let run = p.opening || 0;
  return (
    <Modal title={`كشف حساب ${p.name}`} onClose={onClose} footer={<Button v="primary" onClick={() => window.print()}><Printer size={16} /> طباعة</Button>}>
      <div id="print-sheet" className="bg-surface">
        <Table><thead><tr><Th>التاريخ</Th><Th>البيان</Th><Th n>مدين / دائن</Th><Th n>الرصيد</Th></tr></thead><tbody>
          <tr><Td /><Td className="text-muted">رصيد افتتاحي</Td><Td n /><Td n className="font-bold">{money(run)}</Td></tr>
          {rows.map((r, k) => { run = r2(run + r.amt); return <tr key={k}><Td>{dmy(r.d)}</Td><Td>{r.t}</Td><Td n className={r.amt < 0 ? "text-ok" : ""}>{r.amt < 0 ? "−" : ""}{money(Math.abs(r.amt))}</Td><Td n className="font-bold">{money(run)}</Td></tr>; })}
        </tbody></Table>
      </div>
    </Modal>
  );
}
