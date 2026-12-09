import { Card, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { invNet, partyBalance } from "@/lib/rules";
import { dmy, money } from "@/lib/format";

export function SuppliersPage() {
  const { db } = useDB();
  const sup = Object.entries(db.parties).filter(([, p]) => p.type !== "customer");
  const total = sup.reduce((s, [id]) => s + partyBalance(db, id), 0);
  return (
    <>
      <PageHeader title="المصنع والموردين" sub="موجب = عليك ليه" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile lead label="إجمالي المستحق" value={money(total)} />
        {sup.map(([id, p]) => <Tile key={id} label={p.name} tone="bad" value={money(partyBalance(db, id))} />)}
      </div>
      <Card className="mt-6" title="فواتير الشراء والمدفوعات" flush>
        <Table><thead><tr><Th>التاريخ</Th><Th>الجهة</Th><Th>البيان</Th><Th n>المبلغ</Th></tr></thead><tbody>
          {[
            ...Object.values(db.invoices).filter((i) => i.type !== "sale").map((i) => ({ d: i.date, p: i.partyId, t: `${i.type === "factory" ? "فاتورة مصنع" : "فاتورة تغليف"} ${i.no}`, a: invNet(i), pay: false })),
            ...Object.values(db.payments).filter((y) => db.parties[y.partyId]?.type !== "customer").map((y) => ({ d: y.date, p: y.partyId, t: `دفعة (${y.method}) ${y.note ?? ""}`, a: y.amount, pay: true })),
          ].sort((a, b) => b.d.localeCompare(a.d)).map((r, k) => (
            <tr key={k}><Td>{dmy(r.d)}</Td><Td>{db.parties[r.p]?.name}</Td><Td>{r.t} {r.pay && <Pill v="ok" className="ms-1">دفعنا</Pill>}</Td><Td n className={`font-bold ${r.pay ? "text-ok" : ""}`}>{r.pay ? "−" : ""}{money(r.a)}</Td></tr>))}
        </tbody></Table>
      </Card>
    </>
  );
}
