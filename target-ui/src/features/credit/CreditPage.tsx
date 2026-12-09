import { CreditCard } from "lucide-react";
import { Bar, Button, Card, Empty, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { customers, openInvoices, partyBalance } from "@/lib/rules";
import { dmy, fmt0, money } from "@/lib/format";
import { go } from "@/lib/router";

export function CreditPage() {
  const { db } = useDB(); const dlg = useDialogs();
  const rows = customers(db).filter(([, p]) => p.credit || p.opening > 0).map(([id, p]) => {
    const bal = partyBalance(db, id), open = openInvoices(db, id), late = open.filter((o) => o.overdue);
    return { id, p, bal, oldest: open[0], late, pct: p.creditLimit ? (bal / p.creditLimit) * 100 : 0 };
  });
  const total = rows.reduce((s, r) => s + Math.max(0, r.bal), 0), lateSum = rows.reduce((s, r) => s + r.late.reduce((a, o) => a + o.remaining, 0), 0);
  return (
    <>
      <PageHeader title="البيع الآجل" sub="الحدود والمتأخرات والفواتير المفتوحة" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile lead label="إجمالي الآجل" value={money(total)} />
        <Tile label="المتأخر" tone="bad" value={money(lateSum)} sub={`${rows.filter((r) => r.late.length).length} عميل`} />
        <Tile label="مسموح لهم بالآجل" value={fmt0(rows.filter((r) => r.p.credit).length)} sub="عميل" />
      </div>
      <Card className="mt-6" flush>
        {rows.length ? <Table><thead><tr><Th>العميل</Th><Th>حد الآجل</Th><Th className="w-48">الاستخدام</Th><Th n>الرصيد</Th><Th>أقدم فاتورة</Th><Th>الحالة</Th><Th /></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td><button className="font-semibold hover:text-link" onClick={() => go(`customer/${r.id}`)}>{r.p.name}</button><div className="text-[12.5px] text-muted">{r.p.shop}</div></Td>
              <Td>{r.p.creditLimit ? money(r.p.creditLimit) : "—"}</Td>
              <Td>{r.p.creditLimit ? <div className="space-y-1"><Bar pct={r.pct} /><div className="text-[12px] text-muted">{Math.round(r.pct)}%</div></div> : "—"}</Td>
              <Td n className="font-bold">{money(r.bal)}</Td>
              <Td>{r.oldest ? <>{r.oldest.inv.no}<div className="text-[12px] text-muted">استحقاق {dmy(r.oldest.due)}</div></> : "—"}</Td>
              <Td>{r.late.length ? <Pill v="bad">متأخر</Pill> : r.bal > 0 ? <Pill v="info">في الميعاد</Pill> : <Pill v="ok">مسدّد</Pill>}</Td>
              <Td><Button sm onClick={() => dlg.payment(r.id)}>تحصيل</Button></Td>
            </tr>))}</tbody></Table>
          : <Empty icon={<CreditCard />} title="مفيش بيع آجل لسه" hint="اسمح لعميل بالآجل من ملفه وهيظهر هنا." />}
      </Card>
    </>
  );
}
