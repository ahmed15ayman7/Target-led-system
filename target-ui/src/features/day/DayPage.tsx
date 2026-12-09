import { useState } from "react";
import { ChevronRight, ChevronLeft, Plus } from "lucide-react";
import { Button, Card, Pill, PageHeader, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { addDays, dayName, dmy, fmt0, money, r2, TODAY } from "@/lib/format";
import { dayData, invCartons, invNet, live, locName } from "@/lib/rules";

export function DayPage() {
  const { db } = useDB(); const dlg = useDialogs();
  const [day, setDay] = useState(TODAY);
  const d = dayData(db, day);
  const invs = Object.values(db.invoices).filter((i) => i.type === "sale" && live(i) && i.date === day);
  const pays = Object.values(db.payments).filter((y) => y.date === day);
  const exps = Object.values(db.expenses).filter((e) => e.date === day);
  const sold = Object.values(invs.flatMap((i) => i.lines).reduce<Record<string, { name: string; cartons: number; qty: number; total: number }>>((m, l) => {
    const r = (m[l.ref] ??= { name: l.name, cartons: 0, qty: 0, total: 0 }); r.cartons += l.cartons; r.qty += l.qty; r.total = r2(r.total + l.total); return m;
  }, {}));
  return (
    <>
      <PageHeader title="اليومية" sub={`${dayName(day)} ${dmy(day)}`}
        actions={<>
          <Button aria-label="اليوم اللي قبله" onClick={() => setDay(addDays(day, -1))}><ChevronRight size={16} /></Button>
          <Button onClick={() => setDay(TODAY)} disabled={day === TODAY}>النهارده</Button>
          <Button aria-label="اليوم اللي بعده" onClick={() => setDay(addDays(day, 1))} disabled={day >= TODAY}><ChevronLeft size={16} /></Button>
          <Button v="primary" onClick={() => dlg.invoice()}><Plus size={16} /> فاتورة</Button>
        </>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile lead label="المبيعات" value={money(d.sales)} sub={`${d.invoices} فاتورة`} />
        <Tile label="كاش" value={money(d.cash)} /><Tile label="آجل" value={money(d.credit)} />
        <Tile label="التحصيل" value={money(d.collected)} /><Tile label="المصاريف" value={money(d.expenses)} />
        <Tile label="صافي النقدية" tone={d.netCash >= 0 ? "good" : "bad"} value={money(d.netCash)} />
        <Tile label="ربح تقريبي" value={d.costUnknown ? "غير معروف" : money(r2(d.sales - d.cost))} sub={d.costUnknown ? "فيه صنف من غير سعر تغليف" : "مبيعات − تكلفة"} />
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card title="فواتير اليوم" flush>
          <Table><thead><tr><Th>الفاتورة</Th><Th>العميل</Th><Th>من</Th><Th n>كراتين</Th><Th n>الصافي</Th></tr></thead><tbody>
            {invs.map((i) => <tr key={i.no}><Td className="font-bold">{i.no} {i.payType === "credit" && <Pill v="acc">آجل</Pill>}</Td><Td>{db.parties[i.partyId]?.name}</Td><Td>{locName(db, i.location)}</Td><Td n>{fmt0(invCartons(i))}</Td><Td n className="font-bold">{money(invNet(i))}</Td></tr>)}
            {!invs.length && <tr><Td colSpan={5} className="py-8 text-center text-muted">مفيش فواتير في اليوم ده.</Td></tr>}</tbody></Table>
        </Card>
        <Card title="الأصناف اللي اتباعت" flush>
          <Table><thead><tr><Th>الصنف</Th><Th n>كراتين</Th><Th n>قطع</Th><Th n>القيمة</Th></tr></thead><tbody>
            {sold.map((r) => <tr key={r.name}><Td>{r.name}</Td><Td n>{r.cartons}</Td><Td n>{fmt0(r.qty)}</Td><Td n className="font-bold">{money(r.total)}</Td></tr>)}
            {!sold.length && <tr><Td colSpan={4} className="py-8 text-center text-muted">لسه ماتباعش حاجة.</Td></tr>}</tbody></Table>
        </Card>
        <Card title="التحصيل والمدفوعات" flush>
          <Table><tbody>
            {pays.map((y, k) => { const sup = db.parties[y.partyId]?.type !== "customer"; return <tr key={k}><Td>{db.parties[y.partyId]?.name} <span className="text-[12px] text-muted">· {y.method}</span></Td><Td n><Pill v={sup ? "bad" : "ok"}>{sup ? "دفعنا" : "تحصيل"}</Pill></Td><Td n className="font-bold">{money(y.amount)}</Td></tr>; })}
            {!pays.length && <tr><Td className="py-8 text-center text-muted">مفيش حركة فلوس.</Td></tr>}</tbody></Table>
        </Card>
        <Card title="المصاريف" actions={<Button sm onClick={() => dlg.expense()}><Plus size={14} /> مصروف</Button>} flush>
          <Table><tbody>
            {exps.map((e, k) => <tr key={k}><Td>{e.category}{e.vanId && <span className="text-[12px] text-muted"> · {db.vans[e.vanId]?.name}</span>}</Td><Td n className="font-bold">{money(e.amount)}</Td></tr>)}
            {!exps.length && <tr><Td className="py-8 text-center text-muted">مفيش مصاريف.</Td></tr>}</tbody></Table>
        </Card>
      </div>
    </>
  );
}
