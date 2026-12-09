import { useState } from "react";
import { Printer, FileText } from "lucide-react";
import { Button, Card, Field, Input, Modal, NumInput, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { Facets } from "@/components/Facets";
import { useDB } from "@/state/store";
import { addDays, dmy, fmt, TODAY } from "@/lib/format";
import { logoWhite } from "@/assets/images";

// shortcut: quotes are printed, not saved/numbered (Q-0001) and have no quantities/discount; add both when the DB table exists.
export function QuotePage() {
  const { db } = useDB();
  const prods = Object.entries(db.products).filter(([, p]) => p.active && p.wholesalePrice > 0).sort(([a], [b]) => a.localeCompare(b));
  const [picked, setPicked] = useState<Record<string, number>>(() => Object.fromEntries(prods.map(([id, p]) => [id, p.wholesalePrice])));
  const [on, setOn] = useState<Set<string>>(() => new Set(prods.map(([id]) => id)));
  const [customer, setCustomer] = useState(""); const [days, setDays] = useState(15); const [note, setNote] = useState("");
  const [preview, setPreview] = useState(false);
  const toggle = (id: string) => setOn((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const rows = prods.filter(([id]) => on.has(id));
  const c = db.settings.company;

  return (
    <>
      <PageHeader title="بيان أسعار" sub="اختار الأصناف واكتب سعر خاص لو محتاج" actions={<Button v="primary" disabled={!rows.length} onClick={() => setPreview(true)}><FileText size={16} /> معاينة</Button>} />
      <Card className="mb-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="العميل"><Select value={customer} onChange={(e) => setCustomer(e.target.value)}><option value="">— عميل جديد —</option>{Object.values(db.parties).filter((p) => p.type === "customer").map((p) => <option key={p.name}>{p.name}</option>)}</Select></Field>
          <Field label="مدة الصلاحية (يوم)"><NumInput value={days} onChange={setDays} /></Field>
          <Field label="ملاحظة"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      </Card>
      <Card flush>
        <Table><thead><tr><Th /><Th>الصنف</Th><Th n>في الكرتونة</Th><Th n>سعر القطعة</Th><Th n>سعر الكرتونة</Th></tr></thead><tbody>
          {prods.map(([id, p]) => (
            <tr key={id}><Td><input type="checkbox" aria-label={p.name} checked={on.has(id)} onChange={() => toggle(id)} className="size-4 accent-[var(--brand)]" /></Td>
              <Td className="font-semibold">{p.name}</Td><Td n>{p.perCarton}</Td>
              <Td n><NumInput className="ms-auto w-24" value={picked[id]} onChange={(v) => setPicked({ ...picked, [id]: v })} /></Td>
              <Td n>{fmt(picked[id] * p.perCarton)}</Td></tr>))}
        </tbody></Table>
      </Card>

      {preview && (
        <Modal wide title="معاينة بيان الأسعار" onClose={() => setPreview(false)} footer={<><Button onClick={() => setPreview(false)}>رجوع</Button><Button v="primary" onClick={() => window.print()}><Printer size={16} /> طباعة / PDF</Button></>}>
          <div id="print-sheet" className="mx-auto max-w-[760px] overflow-hidden rounded-control border border-line bg-white text-[#0F1B33]">
            <div className="relative h-24 overflow-hidden text-white"><Facets seed={991} />
              <div className="relative flex h-full items-center justify-between px-6"><img src={logoWhite} alt="Target" className="h-10" /><div className="text-end"><div className="font-display text-[20px] font-extrabold">بيان أسعار</div><div className="text-[12px] opacity-80">Price Quotation</div></div></div></div>
            <div className="p-6 text-[13.5px]">
              <div className="mb-4 flex justify-between"><div>السادة: <b>{customer || "………………"}</b></div><div>التاريخ: {dmy(TODAY)} · صالح حتى {dmy(addDays(TODAY, days))}</div></div>
              <table className="num w-full border-collapse"><thead><tr className="bg-[#F6F8FC] text-[12px] text-[#5B6884]">{["م", "الصنف", "في الكرتونة", "سعر القطعة", "سعر الكرتونة"].map((h) => <th key={h} className="border border-[#DCE3EE] px-2 py-1.5 text-start">{h}</th>)}</tr></thead>
                <tbody>{rows.map(([id, p], k) => <tr key={id}><td className="border border-[#DCE3EE] px-2 py-1.5">{k + 1}</td><td className="border border-[#DCE3EE] px-2 py-1.5">{p.name}</td><td className="border border-[#DCE3EE] px-2 py-1.5">{p.perCarton}</td><td className="border border-[#DCE3EE] px-2 py-1.5">{fmt(picked[id])}</td><td className="border border-[#DCE3EE] px-2 py-1.5 font-bold">{fmt(picked[id] * p.perCarton)}</td></tr>)}</tbody></table>
              {note && <p className="mt-4">ملاحظة: {note}</p>}
              <p className="mt-6 text-[12px] text-[#5B6884]">{c.address} · {c.phone}{c.terms && ` · ${c.terms}`}</p>
            </div>
          </div>
        </Modal>)}
    </>
  );
}
