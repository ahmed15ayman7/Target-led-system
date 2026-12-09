import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button, Card, ConfirmButton, Field, Input, NumInput, PageHeader, Pill, Table, Td, Th } from "@/components/ui";
import { Facets } from "@/components/Facets";
import { useDB } from "@/state/store";
import { useAutosave } from "@/lib/useAutosave";
import { productList } from "@/lib/rules";
import { addDays, dmy, fmt, r2, TODAY } from "@/lib/format";
import { logoWhite } from "@/assets/images";
import type { Quote } from "@/lib/types";

const GROUPS = [["lamp", "لمبات"], ["panel", "بلفونيرات"], ["other", "أخرى"]] as const;
const th = "border border-[#DCE3EE] bg-[#F6F8FC] px-2 py-1.5 text-start text-[12px] text-[#5B6884]";
const td = "border border-[#DCE3EE] px-2 py-1.5";

export function QuotePage() {
  const { db, act } = useDB(); const auto = useAutosave();
  const prods = productList(db).filter(([, p]) => p.active && p.wholesalePrice > 0);
  const [no, setNo] = useState<string | null>(null);
  const [cust, setCust] = useState(() => { const c = sessionStorage.getItem("tg-quote-customer") ?? ""; sessionStorage.removeItem("tg-quote-customer"); return { name: c, phone: "", area: "" }; });
  const [days, setDays] = useState(15), [note, setNote] = useState(""), [withQty, setWithQty] = useState(false), [discount, setDiscount] = useState(0);
  const [price, setPrice] = useState<Record<string, number>>(() => Object.fromEntries(prods.map(([id, p]) => [id, p.wholesalePrice])));
  const [cartons, setCartons] = useState<Record<string, number>>({});
  const [on, setOn] = useState<Set<string>>(() => new Set(prods.map(([id]) => id)));
  const [printedAt, setPrintedAt] = useState<string>();
  const rows = prods.filter(([id]) => on.has(id));
  const lineTotal = (id: string) => r2(price[id] * (cartons[id] || 0) * db.products[id].perCarton);
  const sub = r2(rows.reduce((s, [id]) => s + lineTotal(id), 0)), net = r2(sub - discount);
  const c = db.settings.company;

  const draft = (n: string, printed = printedAt): Quote => ({ no: n, date: TODAY, customer: cust, days, note, withQty, discount, printedAt: printed, lines: rows.map(([id]) => ({ ref: id, price: price[id], cartons: cartons[id] || 0 })) });
  const noRef = useRef(no); noRef.current = no;
  /** a quote takes its number only when it is first saved; empty drafts are never saved */
  const save = (printed?: string) => {
    const n = noRef.current ?? `Q-${String(Object.keys(db.quotes).length + 1).padStart(4, "0")}`;
    if (!noRef.current) { noRef.current = n; setNo(n); }
    act.put("quotes", n, draft(n, printed));
    return n;
  };
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) { touched.current = true; return; }
    if (rows.length && (cust.name || cust.phone || no)) auto.schedule("q", () => save());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cust, days, note, withQty, discount, price, cartons, on]);
  const print = () => { const t = new Date().toISOString(); setPrintedAt(t); save(t); setTimeout(() => window.print(), 50); };
  const open = (q: Quote) => {
    setNo(q.no); noRef.current = q.no; setCust(q.customer); setDays(q.days); setNote(q.note); setWithQty(q.withQty); setDiscount(q.discount); setPrintedAt(q.printedAt);
    setOn(new Set(q.lines.map((l) => l.ref))); setPrice((p) => ({ ...p, ...Object.fromEntries(q.lines.map((l) => [l.ref, l.price])) })); setCartons(Object.fromEntries(q.lines.map((l) => [l.ref, l.cartons])));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const fresh = () => { setNo(null); noRef.current = null; setPrintedAt(undefined); setCartons({}); setDiscount(0); setNote(""); setCust({ name: "", phone: "", area: "" }); };
  const toggle = (id: string) => setOn((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickCustomer = (name: string) => { const p = Object.values(db.parties).find((x) => x.type === "customer" && x.name === name); setCust({ name, phone: p?.phone ?? "", area: p?.area ?? "" }); };

  return (
    <>
      <PageHeader title="بيان أسعار" sub={no ? `${no} · ${printedAt ? "اتطبع" : "مسودة"}${auto.savedAt ? ` · اتحفظ ${auto.savedAt}` : ""}` : "بيتحفظ لوحده أول ما تكتب اسم العميل"} actions={<><Button onClick={fresh}>بيان جديد</Button><Button v="primary" disabled={!rows.length} onClick={print}><Printer size={16} /> حفظ وطباعة</Button></>} />
      <div className="grid gap-5 2xl:grid-cols-[minmax(420px,1fr)_minmax(0,780px)]">
        <div className="space-y-5">
          <Card title="العميل والشروط">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="العميل"><Input list="q-customers" value={cust.name} onChange={(e) => pickCustomer(e.target.value)} /><datalist id="q-customers">{Object.values(db.parties).filter((p) => p.type === "customer").map((p) => <option key={p.name} value={p.name} />)}</datalist></Field>
              <Field label="الموبايل"><Input dir="ltr" inputMode="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} /></Field>
              <Field label="المنطقة"><Input value={cust.area} onChange={(e) => setCust({ ...cust, area: e.target.value })} /></Field>
              <Field label="مدة الصلاحية (يوم)"><NumInput value={days} onChange={setDays} /></Field>
              <Field label="ملاحظة" className="sm:col-span-2"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <label className="flex items-center gap-2 text-[14px] font-semibold"><input type="checkbox" checked={withQty} onChange={(e) => setWithQty(e.target.checked)} className="size-4 accent-[var(--brand)]" /> بيان بكميات وإجمالي</label>
              {withQty && <Field label="خصم"><NumInput value={discount} onChange={setDiscount} /></Field>}
            </div>
          </Card>
          <Card title="بيانات الشركة على البيان">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الاسم القانوني"><Input value={c.legal_name ?? ""} onChange={(e) => act.setCompany({ legal_name: e.target.value })} /></Field>
              <Field label="التليفون"><Input dir="ltr" value={c.phone} onChange={(e) => act.setCompany({ phone: e.target.value })} /></Field>
              <Field label="العنوان" className="sm:col-span-2"><Input value={c.address} onChange={(e) => act.setCompany({ address: e.target.value })} /></Field>
              <Field label="الشروط" className="sm:col-span-2"><textarea className="w-full rounded-control border border-line bg-surface px-3 py-2 text-[14px]" rows={3} value={c.terms} onChange={(e) => act.setCompany({ terms: e.target.value })} /></Field>
            </div>
          </Card>
          {GROUPS.map(([g, label]) => { const list = prods.filter(([, p]) => p.group === g); return list.length ? (
            <Card key={g} title={label} flush>
              <Table><thead><tr><Th /><Th>الكود</Th><Th>الصنف</Th><Th n>السعر</Th>{withQty && <Th n>كراتين</Th>}</tr></thead><tbody>
                {list.map(([id, p]) => (
                  <tr key={id} className={on.has(id) ? "" : "opacity-50"}><Td><input type="checkbox" aria-label={p.name} checked={on.has(id)} onChange={() => toggle(id)} className="size-4 accent-[var(--brand)]" /></Td>
                    <Td className="num text-muted">{p.code}</Td><Td className="font-semibold">{p.name}</Td>
                    <Td n><NumInput className="ms-auto w-24" value={price[id]} onChange={(v) => setPrice({ ...price, [id]: v })} /></Td>
                    {withQty && <Td n><NumInput className="ms-auto w-20" value={cartons[id] || 0} onChange={(v) => setCartons({ ...cartons, [id]: v })} /></Td>}</tr>))}
              </tbody></Table>
            </Card>) : null; })}
        </div>

        <div className="2xl:sticky 2xl:top-4 2xl:self-start">
          <div id="print-sheet" className="overflow-hidden rounded-card border border-line bg-white text-[#0F1B33] shadow-sm">
            <div className="relative h-24 overflow-hidden text-white"><Facets seed={991} />
              <div className="relative flex h-full items-center justify-between px-6"><img src={logoWhite} alt="Target" className="h-10" />
                <div className="text-end"><div className="font-display text-[20px] font-extrabold">بيان أسعار {no && <span className="num text-[13px] font-semibold opacity-80">{no}</span>}</div><div className="text-[12px] opacity-80">{c.legal_name ?? "Price Quotation"}</div></div></div></div>
            <div className="p-6 text-[13.5px]">
              <div className="mb-4 grid grid-cols-2 gap-2">
                <div className="rounded border border-[#DCE3EE] p-2.5"><div className="text-[11px] text-[#5B6884]">السادة</div><b>{cust.name || "………………"}</b>{(cust.area || cust.phone) && <div className="num text-[12px] text-[#5B6884]">{[cust.area, cust.phone].filter(Boolean).join(" · ")}</div>}</div>
                <div className="rounded border border-[#DCE3EE] p-2.5"><div className="text-[11px] text-[#5B6884]">التاريخ</div><b className="num">{dmy(TODAY)}</b><div className="text-[12px] text-[#5B6884]">صالح حتى <span className="num">{dmy(addDays(TODAY, days))}</span></div></div>
              </div>
              <table className="num w-full border-collapse"><thead><tr><th className={th}>م</th><th className={th}>الكود</th><th className={th}>الصنف</th><th className={th}>في الكرتونة</th><th className={th}>سعر القطعة</th><th className={th}>سعر الكرتونة</th>{withQty && <><th className={th}>كراتين</th><th className={th}>الإجمالي</th></>}</tr></thead>
                <tbody>{GROUPS.flatMap(([g, label]) => { const list = rows.filter(([, p]) => p.group === g); return list.length ? [
                  <tr key={g}><td colSpan={withQty ? 8 : 6} className="border border-[#DCE3EE] bg-[#EAF1FF] px-2 py-1 text-[12px] font-bold text-[#0B3A8F]">{label}</td></tr>,
                  ...list.map(([id, p]) => <tr key={id}><td className={td}>{rows.findIndex(([x]) => x === id) + 1}</td><td className={td}>{p.code}</td><td className={`${td} font-semibold`}>{p.name}</td><td className={td}>{p.perCarton}</td><td className={td}>{fmt(price[id])}</td><td className={`${td} font-bold`}>{fmt(price[id] * p.perCarton)}</td>{withQty && <><td className={td}>{cartons[id] || "—"}</td><td className={`${td} font-bold`}>{cartons[id] ? fmt(lineTotal(id)) : "—"}</td></>}</tr>)] : []; })}</tbody></table>
              {withQty && <div className="num mt-3 ms-auto w-56 space-y-1 text-[13px]">
                <div className="flex justify-between"><span>الإجمالي</span><b>{fmt(sub)}</b></div>
                {discount > 0 && <div className="flex justify-between"><span>خصم</span><b>−{fmt(discount)}</b></div>}
                <div className="flex justify-between border-t border-[#DCE3EE] pt-1 text-[15px]"><span>الصافي</span><b>{fmt(net)}</b></div></div>}
              {note && <p className="mt-4">ملاحظة: {note}</p>}
              {c.terms && <p className="mt-4 whitespace-pre-line text-[12px] text-[#5B6884]">{c.terms}</p>}
              <div className="mt-8 grid grid-cols-2 gap-8 text-center text-[12px] text-[#5B6884]"><div className="border-t border-[#DCE3EE] pt-1">توقيع المسؤول</div><div className="border-t border-[#DCE3EE] pt-1">توقيع العميل</div></div>
              <p className="mt-6 border-t border-[#DCE3EE] pt-2 text-center text-[12px] text-[#5B6884]">{c.address} · <span className="num">{c.phone}</span></p>
            </div>
          </div>
        </div>
      </div>

      {!!Object.keys(db.quotes).length && (
        <Card className="mt-6" title="البيانات المحفوظة" flush>
          <Table><thead><tr><Th>الرقم</Th><Th>العميل</Th><Th>التاريخ</Th><Th>الحالة</Th><Th n>أصناف</Th><Th /></tr></thead><tbody>
            {Object.values(db.quotes).reverse().map((q) => <tr key={q.no}><Td className="font-bold">{q.no}</Td><Td>{q.customer.name || "—"}</Td><Td>{dmy(q.date)}</Td><Td>{q.printedAt ? <Pill v="ok">اتطبع</Pill> : <Pill>مسودة</Pill>}</Td><Td n>{q.lines.length}</Td>
              <Td className="flex justify-end gap-2"><Button sm onClick={() => open(q)}>فتح</Button><ConfirmButton label="حذف" onConfirm={() => act.remove("quotes", q.no)} /></Td></tr>)}</tbody></Table>
        </Card>)}
    </>
  );
}
