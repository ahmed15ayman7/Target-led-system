import { useState } from "react";
import { Plus, Receipt, Ban, MessageCircle, Printer, Copy, Pencil, FilePlus2 } from "lucide-react";
import { Button, Card, Chip, Empty, PageHeader, Pill, Table, Td, Th, ConfirmButton, Modal } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { useToast } from "@/state/toast";
import { dmy, fmt0, money, waLink } from "@/lib/format";
import { dueOf, invCartons, invNet, locName } from "@/lib/rules";
import type { Invoice, InvoiceStatus } from "@/lib/types";
import { InvoiceEditor } from "./InvoiceEditor";
import { InvoiceSheet } from "./InvoiceSheet";

const invText = (no: string, name: string, net: number) => `*تارجت للأدوات الكهربائية*\nفاتورة رقم ${no}\nالسادة: ${name}\nالصافي: ${money(net)}`;

const ST: Record<InvoiceStatus, { t: string; v: "info" | "warn" | "ok" | "bad" }> = { new: { t: "جديدة", v: "info" }, out: { t: "مع المندوب", v: "warn" }, delivered: { t: "اتسلّمت", v: "ok" }, cancelled: { t: "ملغية", v: "bad" } };

export function SalesPage() {
  const { db, act } = useDB(); const dlg = useDialogs(); const toast = useToast();
  const [f, setF] = useState<"all" | "out" | "credit" | "delivered">("all");
  const [view, setView] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [edit, setEdit] = useState<{ id?: string; inv: Invoice } | null>(null);
  const rows = Object.entries(db.invoices).filter(([, i]) => i.type === "sale").sort(([, a], [, b]) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no))
    .filter(([, i]) => f === "all" || (f === "out" && i.status !== "delivered" && i.status !== "cancelled") || (f === "credit" && i.payType === "credit") || (f === "delivered" && i.status === "delivered"));
  const v = view ? db.invoices[view] : null;
  return (
    <>
      <PageHeader title="فواتير البيع" sub={`${rows.length} فاتورة`} actions={<Button v="primary" onClick={() => dlg.invoice()}><Plus size={16} /> فاتورة جديدة</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {([["all", "الكل"], ["out", "تحت التوزيع"], ["credit", "آجل"], ["delivered", "اتسلّمت"]] as const).map(([k, l]) => <Chip key={k} active={f === k} onClick={() => setF(k)}>{l}</Chip>)}
      </div>
      <Card flush>
        {rows.length ? (
          <Table>
            <thead><tr><Th>رقم</Th><Th>العميل</Th><Th>التاريخ</Th><Th>من</Th><Th>الدفع</Th><Th n>كراتين</Th><Th n>الإجمالي</Th><Th>الحالة</Th></tr></thead>
            <tbody>
              {rows.map(([id, i]) => {
                const p = db.parties[i.partyId], s = ST[i.status ?? "new"];
                return (
                  <tr key={id} className={`cursor-pointer transition hover:bg-surface-2 ${i.status === "cancelled" ? "opacity-50" : ""}`} onClick={() => setView(id)}>
                    <Td className="font-bold text-brand dark:text-link">{i.no}</Td>
                    <Td><div className="font-semibold">{p?.name}</div><div className="text-[12.5px] text-muted">{p?.area}</div></Td>
                    <Td>{dmy(i.date)}</Td>
                    <Td><div>{locName(db, i.location)}</div>{i.driver && <div className="text-[12.5px] text-muted">{i.driver}</div>}</Td>
                    <Td>{i.payType === "credit" ? <><Pill v="acc">آجل</Pill><div className="mt-0.5 text-[12px] text-muted">حتى {dmy(dueOf(db, i))}</div></> : <Pill v="mute">كاش</Pill>}</Td>
                    <Td n>{fmt0(invCartons(i))}</Td>
                    <Td n className="font-bold">{money(invNet(i))}</Td>
                    <Td><button disabled={i.status === "cancelled"} onClick={(e) => { e.stopPropagation(); act.cycleStatus(id); }} title="دوس لتغيير الحالة"><Pill v={s.v}>{s.t}</Pill></button></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <Empty icon={<Receipt />} title="مفيش فواتير هنا" hint="لما تسجّل أول فاتورة بيع هتظهر في القايمة دي." action={<Button v="primary" onClick={() => dlg.invoice()}>فاتورة جديدة</Button>} />}
      </Card>

      {v && view && (
        <Modal wide={sheet} title={<span>فاتورة {v.no} <Pill v={ST[v.status ?? "new"].v} className="ms-2 align-middle">{ST[v.status ?? "new"].t}</Pill></span>} onClose={() => { setView(null); setSheet(false); }}
          footer={<>
            {v.status !== "cancelled" && <ConfirmButton label="إلغاء" onConfirm={() => { act.cancelInvoice(view); toast("اتلغت الفاتورة"); setView(null); }} />}
            <ConfirmButton label="حذف" onConfirm={() => { act.remove("invoices", view); toast("اتحذفت الفاتورة"); setView(null); }} />
            <span className="grow" />
            <Button sm onClick={() => { setEdit({ id: view, inv: v }); setView(null); }}><Pencil size={14} /> تعديل</Button>
            <Button sm onClick={() => { setEdit({ inv: v }); setView(null); }}><FilePlus2 size={14} /> نسخة</Button>
            <Button sm onClick={() => { navigator.clipboard?.writeText(invText(v.no, db.parties[v.partyId]?.name ?? "", invNet(v))); toast("اتنسخ النص"); }}><Copy size={14} /> نص</Button>
            <Button sm v="accent" onClick={() => (sheet ? window.print() : setSheet(true))}><Printer size={14} /> {sheet ? "طباعة / PDF" : "الفاتورة PDF"}</Button>
            <a href={waLink(db.parties[v.partyId]?.phone ?? "", `*تارجت*\nفاتورة ${v.no}\nالإجمالي: ${money(invNet(v))}`)} target="_blank" rel="noreferrer"><Button><MessageCircle size={16} /> واتساب</Button></a>
          </>}>
          {sheet ? <InvoiceSheet id={view} inv={v} /> : <>
          <div className="mb-4 grid grid-cols-2 gap-3 text-[14px]">
            <div><div className="text-[12.5px] text-muted">العميل</div><b>{db.parties[v.partyId]?.name}</b></div>
            <div><div className="text-[12.5px] text-muted">التاريخ</div><b>{dmy(v.date)}</b></div>
            <div><div className="text-[12.5px] text-muted">البيع من</div><b>{locName(db, v.location)}</b></div>
            <div><div className="text-[12.5px] text-muted">الدفع</div><b>{v.payType === "credit" ? `آجل حتى ${dmy(dueOf(db, v))}` : "كاش"}</b></div>
          </div>
          <div className="overflow-hidden rounded-control border border-line"><Table>
            <thead><tr><Th>الصنف</Th><Th n>كراتين</Th><Th n>قطع</Th><Th n>السعر</Th><Th n>الإجمالي</Th></tr></thead>
            <tbody>{v.lines.map((l, k) => <tr key={k}><Td>{l.name}</Td><Td n>{l.cartons}</Td><Td n>{fmt0(l.qty)}</Td><Td n>{l.price}</Td><Td n className="font-bold">{money(l.total)}</Td></tr>)}</tbody>
          </Table></div>
          <div className="mt-3 flex items-center justify-between rounded-control bg-surface-2 px-4 py-3"><span className="text-muted">الصافي</span><b className="num font-display text-[20px]">{money(invNet(v))}</b></div>
          {v.status === "cancelled" && <div className="mt-3 flex items-center gap-2 text-[13px] text-bad"><Ban size={14} /> الفاتورة دي ملغية ومالهاش أثر على المخزن أو الرصيد.</div>}
          </>}
        </Modal>
      )}
      {edit && <InvoiceEditor edit={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
