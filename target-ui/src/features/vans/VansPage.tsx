import { useSession } from "@/state/session";
import { useState } from "react";
import { Truck, Receipt, Wallet, CreditCard, ArrowLeftRight, MapPin, Plus, Pencil, Download, Undo2 } from "lucide-react";
import { Button, Card, Chip, PageHeader, Tile, Table, Td, Th, Empty } from "@/components/ui";
import { TransferModal } from "@/features/stock/modals";
import { DayClosing, LogModal, VanModal } from "./modals";
import { useDB } from "@/state/store";
import { invNet, live, stockAt } from "@/lib/rules";
import { fmt0, money, TODAY } from "@/lib/format";

export function VansPage() {
  const { db } = useDB();
  const me = useSession()?.user;
  const vans = Object.entries(db.vans).filter(([id, v]) => v.active && (me?.role !== "driver" || id === me.vanId));
  const [sel, setSel] = useState(vans[0]?.[0] ?? "");
  const [modal, setModal] = useState<"load" | "return" | "log" | "edit" | "new" | null>(null);
  const cur = vans.find(([id]) => id === sel) ?? vans[0];
  if (!cur) return <><PageHeader title="العربيات" actions={<Button v="primary" onClick={() => setModal("new")}><Plus size={16} /> عربية جديدة</Button>} /><Card><Empty icon={<Truck />} title="مفيش عربيات" hint="ضيف أول عربية عشان تبدأ التحميل والتقفيل." /></Card>{modal === "new" && <VanModal onClose={() => setModal(null)} />}</>;
  return <>{[cur].map(([id, v]) => {
    const sales = Object.values(db.invoices).filter((i) => i.location === id && i.date === TODAY && live(i) && i.type === "sale");
    const coll = Object.values(db.payments).filter((y) => y.vanId === id && y.date === TODAY).reduce((s, y) => s + y.amount, 0);
    const exp = Object.values(db.expenses).filter((e) => e.vanId === id && e.date === TODAY).reduce((s, e) => s + e.amount, 0);
    const goods = Object.entries(db.products).map(([pid, p]) => ({ p, q: stockAt(db, id, pid) })).filter((x) => x.q > 0);
    type Ev = { t: string; kind: "sale" | "pay" | "exp" | "move"; text: string; amt?: number };
    const ev: Ev[] = [
      ...Object.values(db.vanlog).filter((l) => l.vanId === id && l.date === TODAY).map((l) => ({ t: l.time, kind: "move" as const, text: `${l.kind}${l.place ? " · " + l.place : ""}${l.note ? " — " + l.note : ""}` })),
      ...sales.map((i) => ({ t: (i.createdAt ?? "").slice(11, 16), kind: "sale" as const, text: `فاتورة ${i.no} · ${db.parties[i.partyId]?.name}`, amt: invNet(i) })),
      ...Object.values(db.payments).filter((y) => y.vanId === id && y.date === TODAY).map((y) => ({ t: (y.createdAt ?? "").slice(11, 16), kind: "pay" as const, text: `تحصيل من ${db.parties[y.partyId]?.name}`, amt: y.amount })),
      ...Object.values(db.expenses).filter((e) => e.vanId === id && e.date === TODAY).map((e) => ({ t: (e.createdAt ?? "").slice(11, 16), kind: "exp" as const, text: e.category, amt: e.amount })),
      ...Object.values(db.transfers).filter((t) => t.to === id && t.date === TODAY).map((t) => ({ t: (t.createdAt ?? "").slice(11, 16), kind: "move" as const, text: `تحميل ${t.lines.reduce((s, l) => s + l.qty, 0)} قطعة` })),
    ].sort((a, b) => a.t.localeCompare(b.t));
    const dot = { sale: "bg-ok", pay: "bg-accent", exp: "bg-bad", move: "bg-muted" };
    const ic = { sale: Receipt, pay: CreditCard, exp: Wallet, move: ArrowLeftRight };
    return (
      <div key={id}>
        <PageHeader title={<span className="flex items-center gap-3"><Truck className="text-brand dark:text-link" /> {v.name}</span>} sub={`المندوب: ${v.driver}`}
          actions={<><Button onClick={() => setModal("load")}><Download size={16} /> تحميل</Button><Button onClick={() => setModal("return")}><Undo2 size={16} /> مرتجع</Button><Button v="primary" onClick={() => setModal("log")}><MapPin size={16} /> حركة</Button><Button aria-label="تعديل العربية" onClick={() => setModal("edit")}><Pencil size={16} /></Button><Button aria-label="عربية جديدة" onClick={() => setModal("new")}><Plus size={16} /></Button></>} />
        {vans.length > 1 && <div className="mb-4 flex gap-2">{vans.map(([k, x]) => <Chip key={k} active={k === id} onClick={() => setSel(k)}>{x.name}</Chip>)}</div>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Tile label="بضاعة على العربية" value={fmt0(goods.reduce((s, g) => s + g.q, 0))} sub="قطعة" />
          <Tile lead label="مبيعات النهارده" value={money(sales.reduce((s, i) => s + invNet(i), 0))} />
          <Tile label="تحصيل" value={money(coll)} />
          <Tile label="مصاريف" value={money(exp)} />
          <Tile label="المفروض يتسلّم" tone="accent" value={money(coll - exp)} sub="تحصيل − مصاريف" />
        </div>
        <Card className="mt-6" title="تقفيل اليوم"><DayClosing key={id} vanId={id} expected={coll - exp} /></Card>
        <div className="mt-5 grid gap-5 lg:grid-cols-5">
          <Card className="lg:col-span-3" title="سجل التحركات">
            {ev.length ? <ol className="relative space-y-4 before:absolute before:inset-y-2 before:start-[15px] before:w-px before:bg-line">
              {ev.map((e, k) => { const I = ic[e.kind]; return (
                <li key={k} className="relative flex items-start gap-3"><span className={`z-10 grid size-8 shrink-0 place-items-center rounded-full text-white ${dot[e.kind]}`}><I size={14} /></span>
                  <div className="flex-1 pt-0.5"><div className="text-[14px] font-medium">{e.text}</div><div className="text-[12px] text-muted num">{e.t}</div></div>
                  {e.amt != null && <b className="num pt-0.5">{money(e.amt)}</b>}</li>); })}</ol>
              : <Empty icon={<MapPin />} title="مفيش تحركات النهارده" />}
          </Card>
          <Card className="lg:col-span-2" title="البضاعة على العربية" flush>
            <Table><thead><tr><Th>الصنف</Th><Th n>كراتين</Th><Th n>قطع</Th></tr></thead><tbody>
              {goods.map(({ p, q }) => <tr key={p.code}><Td>{p.name}</Td><Td n>{(q / p.perCarton).toFixed(1)}</Td><Td n className="font-bold">{fmt0(q)}</Td></tr>)}</tbody></Table>
          </Card>
        </div>
        {modal === "load" && <TransferModal from="main" to={id} onClose={() => setModal(null)} />}
        {modal === "return" && <TransferModal from={id} to="main" onClose={() => setModal(null)} />}
        {modal === "log" && <LogModal vanId={id} onClose={() => setModal(null)} />}
        {modal === "edit" && <VanModal id={id} onClose={() => setModal(null)} />}
        {modal === "new" && <VanModal onClose={() => setModal(null)} />}
      </div>); })}</>;
}
