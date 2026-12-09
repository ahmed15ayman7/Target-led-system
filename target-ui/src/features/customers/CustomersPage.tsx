import { useState } from "react";
import { Phone, MapPin, MessageCircle, Search, ArrowRight, CreditCard, Receipt, Users, Plus, Pencil, ScrollText, FileText } from "lucide-react";
import { PartyModal } from "./PartyModal";
import { LedgerModal } from "./LedgerModal";
import { Button, Card, Chip, Empty, Input, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { customers, lastDealing, openInvoices, partyBalance, invNet, live } from "@/lib/rules";
import { dmy, fmt0, money, phoneUi, waLink } from "@/lib/format";
import { go } from "@/lib/router";

export function CustomersPage() {
  const { db } = useDB(); const dlg = useDialogs();
  const [q, setQ] = useState(""); const [area, setArea] = useState(""); const [add, setAdd] = useState(false);
  const all = customers(db);
  const areas = [...new Set(all.map(([, p]) => p.area))];
  const list = all.filter(([, p]) => (!area || p.area === area) && `${p.name} ${p.shop} ${p.phone}`.includes(q));
  return (
    <>
      <PageHeader title="العملاء" sub={`${all.length} عميل`} actions={<><Button onClick={() => dlg.payment()}><CreditCard size={16} /> تحصيل</Button><Button v="primary" onClick={() => setAdd(true)}><Plus size={16} /> عميل جديد</Button></>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72"><Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" /><Input className="ps-9" placeholder="ابحث بالاسم أو المحل أو الموبايل" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Chip active={!area} onClick={() => setArea("")}>كل المناطق</Chip>
        {areas.map((a) => <Chip key={a} active={area === a} onClick={() => setArea(a)}>{a}</Chip>)}
      </div>
      {list.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map(([id, p]) => {
            const bal = partyBalance(db, id), late = openInvoices(db, id).some((o) => o.overdue);
            return (
              <button key={id} onClick={() => go(`customer/${id}`)} className="animate-rise rounded-card border border-line bg-surface p-5 text-start shadow-card transition hover:-translate-y-0.5 hover:border-brand/40">
                <div className="flex items-start justify-between gap-3">
                  <div><div className="font-display text-[17px] font-bold">{p.name}</div><div className="text-[13px] text-muted">{p.shop}</div></div>
                  <Pill v={late ? "bad" : bal > 0 ? "warn" : "ok"}>{bal > 0 ? money(bal) : "مفيش رصيد"}</Pill>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                  <span className="flex items-center gap-1"><Phone size={13} /><span className="ltr">{phoneUi(p.phone)}</span></span>
                  <span className="flex items-center gap-1"><MapPin size={13} />{p.area}</span>
                  {p.credit ? <Pill v="acc">آجل</Pill> : <Pill>كاش</Pill>}
                </div>
                <div className="mt-3 border-t border-line-2 pt-2.5 text-[12.5px] text-muted">آخر تعامل: {dmy(lastDealing(db, id))}</div>
              </button>
            );
          })}
        </div>
      ) : <Card><Empty icon={<Users />} title="مفيش عملاء بالشكل ده" hint="غيّر البحث أو المنطقة." /></Card>}
      {add && <PartyModal onClose={() => setAdd(false)} onSaved={(id) => go(`customer/${id}`)} />}
    </>
  );
}

export function CustomerProfile({ id }: { id: string }) {
  const { db } = useDB(); const dlg = useDialogs();
  const [modal, setModal] = useState<"edit" | "ledger" | null>(null);
  const p = db.parties[id];
  if (!p) return <Card><Empty icon={<Users />} title="العميل مش موجود" action={<Button onClick={() => go("customers")}>رجوع للعملاء</Button>} /></Card>;
  const bal = partyBalance(db, id), open = openInvoices(db, id);
  const invs = Object.entries(db.invoices).filter(([, i]) => i.partyId === id && i.type === "sale").sort(([, a], [, b]) => b.date.localeCompare(a.date));
  const bought = invs.filter(([, i]) => live(i)).reduce((s, [, i]) => s + invNet(i), 0);
  return (
    <>
      <button onClick={() => go("customers")} className="mb-3 flex items-center gap-1 text-[13px] font-semibold text-link"><ArrowRight size={14} /> كل العملاء</button>
      <PageHeader title={p.name} sub={`${p.shop ?? ""} · ${p.area}`} actions={<>
        <Button v="primary" onClick={() => dlg.invoice(id)}><Receipt size={16} /> فاتورة</Button>
        <Button onClick={() => dlg.payment(id)}><CreditCard size={16} /> تحصيل</Button>
        <Button onClick={() => setModal("ledger")}><ScrollText size={16} /> كشف حساب</Button>
        <Button onClick={() => { sessionStorage.setItem("tg-quote-customer", p.name); go("quote"); }}><FileText size={16} /> بيان أسعار</Button>
        <Button onClick={() => setModal("edit")}><Pencil size={16} /> تعديل</Button>
        <a href={waLink(p.phone)} target="_blank" rel="noreferrer"><Button><MessageCircle size={16} /> واتساب</Button></a>
      </>} />
      {modal === "edit" && <PartyModal id={id} onClose={() => setModal(null)} />}
      {modal === "ledger" && <LedgerModal id={id} onClose={() => setModal(null)} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile lead label="الرصيد (ليك عنده)" value={money(bal)} />
        <Tile label="مشترياته" value={money(bought)} sub={`${invs.length} فاتورة`} />
        <Tile label="حد الآجل" value={p.credit ? money(p.creditLimit ?? 0) : "كاش فقط"} sub={p.credit ? `${p.creditDays} يوم` : undefined} />
        <Tile label="فواتير مفتوحة" tone={open.some((o) => o.overdue) ? "bad" : undefined} value={fmt0(open.length)} sub={open.some((o) => o.overdue) ? "فيها متأخر" : "في الميعاد"} />
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card title="الفواتير المفتوحة (FIFO)" flush>
          {open.length ? <Table><thead><tr><Th>الفاتورة</Th><Th>الاستحقاق</Th><Th n>الباقي</Th><Th>الحالة</Th></tr></thead><tbody>
            {open.map((o) => <tr key={o.id}><Td className="font-bold">{o.inv.no}</Td><Td>{dmy(o.due)}</Td><Td n className="font-bold">{money(o.remaining)}</Td><Td><Pill v={o.overdue ? "bad" : "info"}>{o.overdue ? "متأخرة" : "مفتوحة"}</Pill></Td></tr>)}</tbody></Table>
            : <Empty icon={<Receipt />} title="مفيش فواتير مفتوحة" hint="كل فواتير العميل مسدّدة." />}
        </Card>
        <Card title="آخر الفواتير" flush>
          <Table><thead><tr><Th>الفاتورة</Th><Th>التاريخ</Th><Th n>الإجمالي</Th></tr></thead><tbody>
            {invs.map(([k, i]) => <tr key={k}><Td className="font-bold">{i.no}</Td><Td>{dmy(i.date)}</Td><Td n>{money(invNet(i))}</Td></tr>)}
            {!invs.length && <tr><Td colSpan={3} className="text-center text-muted">لسه مفيش فواتير.</Td></tr>}</tbody></Table>
        </Card>
      </div>
    </>
  );
}
