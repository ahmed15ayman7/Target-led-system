import { useState } from "react";
import { Button, ConfirmButton, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import type { Party, PartyType } from "@/lib/types";
import { METHOD_LABEL } from "@/lib/rules";

const TYPES: Record<PartyType, string> = { customer: "عميل", factory: "المصنع", supplier: "مورد" };
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

/** new / edit a customer or supplier. onSaved gets the id (used by the invoice editor's "+" button). */
export function PartyModal({ id, type = "customer", onClose, onSaved }: { id?: string; type?: PartyType; onClose: () => void; onSaved?: (id: string) => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const [p, setP] = useState<Party>(id ? db.parties[id] : { name: "", shop: "", type, phone: "", area: "", address: "", credit: false, creditLimit: 0, creditDays: 15, opening: 0 });
  const set = (f: Partial<Party>) => setP({ ...p, ...f });
  const cust = p.type === "customer";
  const dup = cust && p.phone && Object.entries(db.parties).some(([k, o]) => k !== id && o.phone === p.phone);
  return (
    <Modal title={id ? `تعديل ${p.name}` : `إضافة ${TYPES[p.type]}`} onClose={onClose}
      footer={<>
        {id && p.type === "customer" && !Object.values(db.invoices).some((i) => i.partyId === id) && <ConfirmButton label="حذف" onConfirm={() => { act.remove("parties", id); toast("اتحذف العميل"); onClose(); }} />}
        <span className="grow" /><Button onClick={onClose}>رجوع</Button>
        <Button v="primary" disabled={!p.name.trim() || !!dup} onClick={() => { const k = act.put("parties", id ?? null, p); toast("اتحفظ"); onSaved?.(k); onClose(); }}>حفظ</Button>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم"><Input autoFocus value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        {cust && <Field label="المحل"><Input value={p.shop ?? ""} onChange={(e) => set({ shop: e.target.value })} /></Field>}
        <Field label="الموبايل" hint={dup ? "الرقم ده متسجّل لعميل تاني" : undefined}><Input dir="ltr" inputMode="tel" value={p.phone} onChange={(e) => set({ phone: digits(e.target.value) })} /></Field>
        <Field label="المنطقة"><Input value={p.area} onChange={(e) => set({ area: e.target.value })} /></Field>
        {!cust && (
          <div className="sm:col-span-2">
            <div className="mb-1 text-[12.5px] font-semibold text-muted">بيانات التحويل (إنستاباي / فودافون كاش / بنك)</div>
            {(p.methods ?? []).map((m, i) => (
              <div key={i} className="mb-2 flex gap-2">
                <Select className="w-40" value={m.method} onChange={(e) => set({ methods: p.methods!.map((x, k) => (k === i ? { ...x, method: e.target.value as typeof m.method } : x)) })}>{Object.entries(METHOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                <Input dir="ltr" value={m.number} onChange={(e) => set({ methods: p.methods!.map((x, k) => (k === i ? { ...x, number: e.target.value } : x)) })} />
                <Button sm aria-label="حذف" onClick={() => set({ methods: p.methods!.filter((_, k) => k !== i) })}>×</Button>
              </div>))}
            <Button sm onClick={() => set({ methods: [...(p.methods ?? []), { method: "instapay", number: "" }] })}>+ رقم تحويل</Button>
          </div>)}
        {cust && <Field label="العنوان" className="sm:col-span-2"><Input value={p.address ?? ""} onChange={(e) => set({ address: e.target.value })} /></Field>}
        <Field label="رصيد افتتاحي"><NumInput value={p.opening} onChange={(v) => set({ opening: v })} /></Field>
        {cust && <Field label="الدفع"><Select value={p.credit ? "credit" : "cash"} onChange={(e) => set({ credit: e.target.value === "credit" })}><option value="cash">كاش فقط</option><option value="credit">آجل مسموح</option></Select></Field>}
        {cust && p.credit && <><Field label="حد الآجل"><NumInput value={p.creditLimit ?? 0} onChange={(v) => set({ creditLimit: v })} /></Field><Field label="مدة السداد (يوم)"><NumInput value={p.creditDays ?? 15} onChange={(v) => set({ creditDays: v })} /></Field></>}
      </div>
    </Modal>
  );
}
