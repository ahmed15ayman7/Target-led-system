import { useState } from "react";
import { Factory, Package, Wallet } from "lucide-react";
import { PaymentModal } from "@/features/customers/PaymentModal";
import { SupplierInvoiceModal } from "@/features/stock/modals";
import { Button, Card, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { invNet, partyBalance } from "@/lib/rules";
import { go } from "@/lib/router";
import { dmy, money } from "@/lib/format";

export function SuppliersPage() {
  const { db } = useDB();
  const [modal, setModal] = useState<"factory" | "pack" | "pay" | null>(null);
  const sup = Object.entries(db.parties).filter(([, p]) => p.type !== "customer");
  const purchases = Object.entries(db.invoices).filter(([, i]) => i.type !== "sale" && i.status !== "cancelled");
  const pending = purchases.filter(([, i]) => i.type === "factory" && i.receivedConfirmed === false).length;
  const factoryBal = sup.filter(([, p]) => p.type === "factory").reduce((s, [id]) => s + partyBalance(db, id), 0);
  const supBal = sup.filter(([, p]) => p.type === "supplier").reduce((s, [id]) => s + partyBalance(db, id), 0);
  const rows = [
    ...purchases.map(([id, i]) => ({ id, d: i.date, p: i.partyId, kind: i.type as string, no: i.no, a: invNet(i), conf: i.type === "factory" ? i.receivedConfirmed !== false : null })),
    ...Object.values(db.payments).filter((y) => db.parties[y.partyId]?.type !== "customer").map((y) => ({ id: "", d: y.date, p: y.partyId, kind: "pay", no: `${y.method}${y.reference ? ` · ${y.reference}` : ""}`, a: y.amount, conf: null })),
  ].sort((a, b) => b.d.localeCompare(a.d));
  return (
    <>
      <PageHeader title="المشتريات والموردين" sub="موجب = عليك ليه" actions={<><Button onClick={() => setModal("factory")}><Factory size={16} /> فاتورة مصنع</Button><Button onClick={() => setModal("pack")}><Package size={16} /> فاتورة تغليف</Button><Button v="primary" onClick={() => setModal("pay")}><Wallet size={16} /> دفعة</Button></>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile lead label="رصيد المصنع" value={money(factoryBal)} />
        <Tile label="رصيد الموردين" tone="bad" value={money(supBal)} />
        <Tile label="استلام غير مؤكد" tone={pending ? "bad" : undefined} value={String(pending)} />
        <Tile label="فواتير شراء" value={String(purchases.length)} />
      </div>
      <Card className="mt-6" title="فواتير الشراء والمدفوعات" flush>
        <Table><thead><tr><Th>التاريخ</Th><Th>الجهة</Th><Th>النوع</Th><Th>الاستلام</Th><Th n>المبلغ</Th></tr></thead><tbody>
          {rows.map((r, k) => (
            <tr key={k} className={r.id ? "cursor-pointer hover:bg-line/30" : ""} onClick={() => r.id && go(`purchase/${r.id}`)}>
              <Td>{dmy(r.d)}</Td><Td>{db.parties[r.p]?.name}</Td>
              <Td>{r.kind === "pay" ? <>دفعة ({r.no}) <Pill v="ok" className="ms-1">دفعنا</Pill></> : `${r.kind === "factory" ? "فاتورة مصنع" : "فاتورة تغليف"} ${r.no}`}</Td>
              <Td>{r.conf === null ? "—" : r.conf ? <Pill v="ok">مؤكد</Pill> : <Pill v="warn">لسه</Pill>}</Td>
              <Td n className={`font-bold ${r.kind === "pay" ? "text-ok" : ""}`}>{r.kind === "pay" ? "−" : ""}{money(r.a)}</Td></tr>))}
        </tbody></Table>
      </Card>
      {(modal === "factory" || modal === "pack") && <SupplierInvoiceModal kind={modal} onClose={() => setModal(null)} />}
      {modal === "pay" && <PaymentModal suppliers onClose={() => setModal(null)} />}
    </>
  );
}
