import { useState } from "react";
import { Button, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { money, TODAY } from "@/lib/format";

export const EXP_CATS = ["بنزين وسولار", "صيانة العربية", "أكل ومشروبات", "يوميات ومرتبات", "نقل وشحن", "كارتة ومواقف", "إيجار ومرافق", "نثريات", "أخرى"];
export function ExpenseModal({ onClose }: { onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const [category, setCat] = useState(EXP_CATS[0]); const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(TODAY); const [vanId, setVan] = useState(""); const [note, setNote] = useState("");
  return (
    <Modal title="مصروف جديد" onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button><Button v="primary" disabled={amount <= 0} onClick={() => { act.addExpense({ date, category, amount, vanId: vanId || undefined, note }); toast(`اتسجّل مصروف ${money(amount)}`); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="البند"><Select value={category} onChange={(e) => setCat(e.target.value)}>{EXP_CATS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="المبلغ"><NumInput autoFocus value={amount} onChange={setAmount} /></Field>
        <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="العربية (اختياري)"><Select value={vanId} onChange={(e) => setVan(e.target.value)}><option value="">بدون</option>{Object.entries(db.vans).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</Select></Field>
        <Field label="ملاحظة" className="sm:col-span-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري" /></Field>
      </div>
    </Modal>
  );
}
