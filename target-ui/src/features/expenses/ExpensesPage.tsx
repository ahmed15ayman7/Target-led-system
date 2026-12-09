import { Plus, Wallet } from "lucide-react";
import { Button, Card, Empty, PageHeader, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { dmy, money, r2 } from "@/lib/format";

export function ExpensesPage() {
  const { db } = useDB(); const dlg = useDialogs();
  const rows = Object.values(db.expenses).sort((a, b) => b.date.localeCompare(a.date));
  const total = r2(rows.reduce((s, e) => s + e.amount, 0));
  const byCat = Object.entries(rows.reduce<Record<string, number>>((m, e) => ((m[e.category] = (m[e.category] || 0) + e.amount), m), {})).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...byCat.map(([, v]) => v));
  return (
    <>
      <PageHeader title="المصاريف" sub="ديسمبر 2026" actions={<Button v="primary" onClick={() => dlg.expense()}><Plus size={16} /> مصروف جديد</Button>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Tile lead label="إجمالي الشهر" value={money(total)} sub={`${rows.length} بند`} />
        <Card title="حسب البند" className="lg:col-span-2">
          {byCat.length ? <div className="space-y-3">{byCat.map(([c, v]) => (
            <div key={c} className="flex items-center gap-3 text-[13.5px]"><span className="w-32 shrink-0">{c}</span>
              <div className="h-6 flex-1 overflow-hidden rounded-[6px] bg-line-2"><div className="h-full rounded-[6px] bg-accent" style={{ width: `${(v / max) * 100}%` }} /></div>
              <b className="num w-24 text-end">{money(v)}</b></div>))}</div> : <span className="text-muted">لسه مفيش مصاريف.</span>}
        </Card>
      </div>
      <Card className="mt-5" flush>
        {rows.length ? <Table><thead><tr><Th>التاريخ</Th><Th>البند</Th><Th>العربية</Th><Th>ملاحظة</Th><Th n>المبلغ</Th></tr></thead><tbody>
          {rows.map((e, k) => <tr key={k}><Td>{dmy(e.date)}</Td><Td className="font-semibold">{e.category}</Td><Td>{e.vanId ? db.vans[e.vanId]?.name : "—"}</Td><Td className="text-muted">{e.note || "—"}</Td><Td n className="font-bold">{money(e.amount)}</Td></tr>)}</tbody></Table>
          : <Empty icon={<Wallet />} title="مفيش مصاريف" hint="سجّل أول مصروف من الزرار فوق." />}
      </Card>
    </>
  );
}
