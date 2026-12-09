import { useSession } from "@/state/session";
import { useMemo, useState } from "react";
import { Plus, Trash2, AlertTriangle, Ban } from "lucide-react";
import { Button, Field, Input, Modal, NumInput, Select, Pill } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { addDays, fmt0, money, TODAY, r2 } from "@/lib/format";
import { checkSale, invNet, invSub, locations, locName, nextNo, openInvoices, partyBalance, stockAt, productList } from "@/lib/rules";
import type { Invoice, InvoiceLine } from "@/lib/types";
import type { Prefill } from "@/state/dialogs";
import { PartyModal } from "@/features/customers/PartyModal";

const lastLoc = () => { try { return localStorage.getItem("tg-loc") || "main"; } catch { return "main"; } };

/** `edit.id` set = editing that invoice; without id = a copy of `edit.inv` saved as a new invoice. */
export function InvoiceEditor({ onClose, partyId: initParty, prefill, edit }: { onClose: () => void; partyId?: string; prefill?: Prefill; edit?: { id?: string; inv: Invoice } }) {
  const { db, act } = useDB();
  const toast = useToast();
  const custs = Object.entries(db.parties).filter(([, p]) => p.type === "customer");
  const prods = productList(db).filter(([, p]) => p.active && p.wholesalePrice > 0);
  const e = edit?.inv;
  const [partyId, setParty] = useState(e?.partyId ?? initParty ?? custs[0]?.[0] ?? "");
  const me = useSession()?.user; const driverVan = me?.role === "driver" ? me.vanId : undefined;
  const [location, setLoc] = useState(driverVan ?? e?.location ?? lastLoc());
  const [payType, setPay] = useState<"cash" | "credit">(e?.payType ?? "cash");
  const [date, setDate] = useState(edit?.id ? e!.date : TODAY);
  const [due, setDue] = useState(e?.dueDate ?? "");
  const [discount, setDisc] = useState(e?.discount ?? 0);
  const [paidTouched, setPaidTouched] = useState<number | null>(() => edit?.id ? Object.values(db.payments).filter((y) => y.invoiceId === edit.id).reduce((s, y) => s + y.amount, 0) : null);
  const [lines, setLines] = useState<InvoiceLine[]>(() => e?.lines ?? prefill?.lines.filter((l) => db.products[l.ref]).map((l) => mk(l.ref, l.cartons)) ?? []);
  const [newParty, setNewParty] = useState(false);
  const party = db.parties[partyId];
  const no = useMemo(() => (edit?.id ? e!.no : nextNo(db, "sale")), [db, edit, e]);

  function mk(ref: string, cartons: number): InvoiceLine {
    const p = db.products[ref]; const qty = cartons * p.perCarton;
    return { ref, name: p.name, cartons, qty, price: p.wholesalePrice, total: r2(qty * p.wholesalePrice) };
  }
  const addLine = () => setLines((l) => [...l, mk(prods[0][0], 1)]);
  const patch = (i: number, f: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, k) => {
    if (k !== i) return l;
    let n = { ...l, ...f };
    if (f.ref) n = mk(f.ref, l.cartons || 1);
    else if ("cartons" in f) n.qty = (f.cartons || 0) * (db.products[n.ref]?.perCarton || 1);
    n.total = r2(n.qty * n.price); return n;
  }));

  const inv: Invoice = { type: "sale", no, date, partyId, location, payType, dueDate: payType === "credit" ? due || addDays(date, party?.creditDays ?? 15) : undefined, lines, discount, status: edit?.id ? e!.status : "new", note: e?.note, driver: location !== "main" ? db.vans[location]?.driver : undefined };
  const net = invNet(inv);
  const paid = payType === "cash" ? paidTouched ?? net : paidTouched ?? 0;
  const { block, warn } = checkSale(db, inv, party);
  const bal = partyBalance(db, partyId), open = openInvoices(db, partyId);
  const canSave = lines.length > 0 && !block.length && !!partyId;

  const save = () => { try { localStorage.setItem("tg-loc", location); } catch { /* ignore */ } const id = act.saveInvoice(inv, paid, edit?.id); if (prefill) act.setOrder(prefill.orderId, { status: "converted", invoiceId: id }); toast(edit?.id ? `اتعدّلت فاتورة ${no}` : `اتحفظت فاتورة ${no}`); onClose(); };

  return (
    <>
    <Modal wide title={<span>{edit?.id ? "تعديل فاتورة" : "فاتورة بيع جديدة"} <Pill v="info" className="ms-2 align-middle">{no}</Pill></span>} onClose={onClose}
      footer={<>
        <div className="me-auto text-[13px] text-muted">الصافي <b className="num font-display text-[18px] text-ink">{money(net)}</b></div>
        <Button onClick={onClose}>رجوع</Button>
        <Button v="primary" disabled={!canSave} onClick={save}>حفظ الفاتورة</Button>
      </>}>
      <div className="grid gap-4 md:grid-cols-4">
        <Field label="العميل" className="md:col-span-2">
          <div className="flex gap-2">
            <Select value={partyId} onChange={(ev) => { setParty(ev.target.value); setPaidTouched(null); }}>{custs.map(([id, p]) => <option key={id} value={id}>{p.name}{p.shop ? ` · ${p.shop}` : ""}</option>)}</Select>
            <Button sm aria-label="عميل جديد" onClick={() => setNewParty(true)}><Plus size={14} /></Button>
          </div>
        </Field>
        <Field label="التاريخ"><Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} /></Field>
        <Field label="البيع من"><Select value={location} disabled={!!driverVan} onChange={(ev) => setLoc(ev.target.value)}>{locations(db).filter((l) => !driverVan || l.id === driverVan).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
      </div>

      {party && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-control bg-surface-2 px-4 py-2.5 text-[13px]">
          <span>الرصيد الحالي: <b className="num">{money(bal)}</b></span>
          <span>{party.credit ? <Pill v="acc">آجل مسموح · حد {fmt0(party.creditLimit || 0)}</Pill> : <Pill>كاش فقط</Pill>}</span>
          {open.some((o) => o.overdue) && <Pill v="bad">عليه متأخرات</Pill>}
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        <Field label="طريقة الدفع">
          <div className="grid grid-cols-2 gap-1 rounded-control border border-line bg-surface-2 p-1">
            {(["cash", "credit"] as const).map((k) => (
              <button key={k} onClick={() => { setPay(k); setPaidTouched(null); }} className={`rounded-[8px] py-1.5 text-[13.5px] font-semibold transition ${payType === k ? "bg-brand text-white shadow" : "text-muted"}`}>{k === "cash" ? "كاش" : "آجل"}</button>
            ))}
          </div>
        </Field>
        {payType === "credit" && <Field label="ميعاد السداد"><Input type="date" value={due || addDays(date, party?.creditDays ?? 15)} onChange={(ev) => setDue(ev.target.value)} /></Field>}
        <Field label="الخصم"><NumInput value={discount} onChange={setDisc} /></Field>
        <Field label="المدفوع دلوقتي"><NumInput value={paid} onChange={setPaidTouched} /></Field>
      </div>

      <div className="mt-5 overflow-hidden rounded-control border border-line">
        <div className="scroll-x">
          <table className="num w-full min-w-[760px] text-[14px]">
            <thead><tr className="bg-surface-2 text-[12.5px] text-muted">{["الصنف", "كراتين", "قطع", "سعر القطعة", "الإجمالي", ""].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${i ? "text-end" : "text-start"}`}>{h}</th>)}</tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-t border-line-2 align-top">
                  <td className="w-[38%] p-2">
                    <Select value={l.ref} onChange={(ev) => patch(i, { ref: ev.target.value })}>{prods.map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</Select>
                    <div className="mt-1 ps-1 text-[12px] text-muted">متاح في {locName(db, location)}: <b>{fmt0(stockAt(db, location, l.ref))}</b> قطعة · {db.products[l.ref].perCarton} في الكرتونة</div>
                  </td>
                  <td className="p-2"><NumInput className="w-20" value={l.cartons} onChange={(v) => patch(i, { cartons: v })} /></td>
                  <td className="p-2"><NumInput className="w-24" value={l.qty} onChange={(v) => patch(i, { qty: v, cartons: Math.round((v / db.products[l.ref].perCarton) * 100) / 100 })} /></td>
                  <td className="p-2"><NumInput className="w-24" value={l.price} onChange={(v) => patch(i, { price: v })} /></td>
                  <td className="p-2 pt-4 text-end font-bold">{money(l.total)}</td>
                  <td className="p-2"><button aria-label="حذف السطر" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} className="rounded p-2 text-muted hover:bg-bad-bg hover:text-bad"><Trash2 size={16} /></button></td>
                </tr>
              ))}
              {!lines.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-[13.5px] text-muted">مفيش أصناف لسه. دوس "إضافة صنف" وابدأ بعدد الكراتين.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-line bg-surface-2 px-3 py-2">
          <Button sm onClick={addLine}><Plus size={14} /> إضافة صنف</Button>
          <span className="text-[13px] text-muted">إجمالي الأصناف <b className="num text-ink">{money(invSub(inv))}</b></span>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {block.map((m) => <div key={m} className="flex items-start gap-2 rounded-control border border-bad/30 bg-bad-bg px-3 py-2 text-[13.5px] font-medium text-bad"><Ban size={16} className="mt-0.5 shrink-0" />{m}</div>)}
        {warn.map((m) => <div key={m} className="flex items-start gap-2 rounded-control border border-warn/30 bg-warn-bg px-3 py-2 text-[13.5px] text-warn"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{m}</div>)}
      </div>
    </Modal>
      {newParty && <PartyModal onClose={() => setNewParty(false)} onSaved={(id) => { setParty(id); setNewParty(false); }} />}
    </>
  );
}
