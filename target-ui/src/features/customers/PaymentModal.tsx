import { useState } from "react";
import { Button, Field, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { money } from "@/lib/format";
import { partyBalance, customers } from "@/lib/rules";

export function PaymentModal({ onClose, partyId: init, suppliers }: { onClose: () => void; partyId?: string; suppliers?: boolean }) {
  const { db, act } = useDB(); const toast = useToast();
  const list = suppliers ? Object.entries(db.parties).filter(([, p]) => p.type !== "customer") : customers(db);
  const [partyId, setParty] = useState(init ?? list[0]?.[0]);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState("كاش");
  const bal = partyBalance(db, partyId);
  return (
    <Modal title={suppliers ? "دفعة لمورد" : "تحصيل من عميل"} onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button><Button v="primary" disabled={amount <= 0} onClick={() => { act.addPayment({ partyId, amount, method }); toast(`اتسجّل ${suppliers ? "دفعة" : "تحصيل"} ${money(amount)}`); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4">
        <Field label="العميل"><Select value={partyId} onChange={(e) => setParty(e.target.value)}>{list.map(([id, p]) => <option key={id} value={id}>{p.name}{p.shop ? ` · ${p.shop}` : ""}</option>)}</Select></Field>
        <div className="rounded-control bg-surface-2 px-4 py-3 text-[14px]">الرصيد الحالي: <b className="num font-display text-[18px]">{money(bal)}</b> <span className="text-muted">({suppliers ? "عليك ليه" : "ليك عنده"})</span></div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="المبلغ"><NumInput autoFocus value={amount} onChange={setAmount} /></Field>
          <Field label="الطريقة"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{["كاش", "شيك", "تحويل", "إنستاباي"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
        </div>
        {amount > 0 && <div className="text-[13px] text-muted">الرصيد بعد التحصيل: <b className="num text-ink">{money(bal - amount)}</b></div>}
      </div>
    </Modal>
  );
}
