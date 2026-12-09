import { useState } from "react";
import { Button, ConfirmButton, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { TODAY } from "@/lib/format";
import type { Van } from "@/lib/types";

export const LOG_KINDS = ["خروج من المخزن", "وصول عند عميل", "زيارة بدون بيع", "تسليم طلب", "تموين بنزين", "استراحة", "عطل / تأخير", "رجوع للمخزن", "أخرى"];

export function LogModal({ vanId, onClose }: { vanId: string; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const now = new Date().toTimeString().slice(0, 5);
  const [f, setF] = useState({ kind: LOG_KINDS[0], time: now, partyId: "", place: "", note: "" });
  return (
    <Modal title="حركة للعربية" onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button>
      <Button v="primary" onClick={() => { act.put("vanlog", null, { vanId, date: TODAY, time: f.time, kind: f.kind, place: f.place, note: f.note, partyId: f.partyId || undefined }); toast("اتسجّلت الحركة"); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نوع الحركة"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{LOG_KINDS.map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="الساعة"><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        <Field label="العميل (اختياري)"><Select value={f.partyId} onChange={(e) => setF({ ...f, partyId: e.target.value })}><option value="">بدون</option>{Object.entries(db.parties).filter(([, p]) => p.type === "customer").map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</Select></Field>
        <Field label="المكان"><Input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></Field>
        <Field label="ملاحظة" className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function VanModal({ id, onClose }: { id?: string; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const [v, setV] = useState<Van>(id ? db.vans[id] : { name: "", driver: "", active: true });
  return (
    <Modal title={id ? `تعديل ${v.name}` : "عربية جديدة"} onClose={onClose} footer={<>
      {id && <ConfirmButton label="إيقاف" onConfirm={() => { act.put("vans", id, { ...v, active: false }); toast("اتوقفت العربية"); onClose(); }} />}<span className="grow" />
      <Button onClick={onClose}>رجوع</Button><Button v="primary" disabled={!v.name.trim()} onClick={() => { act.put("vans", id ?? null, v); toast("اتحفظت"); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="اسم العربية"><Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="المندوب"><Input value={v.driver} onChange={(e) => setV({ ...v, driver: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** Day closing: expected cash = van collections − van expenses; difference < 0 is a shortage (docs/02 §9). */
export function DayClosing({ vanId, expected }: { vanId: string; expected: number }) {
  const { db, act } = useDB(); const toast = useToast();
  const key = `${vanId}-${TODAY}`;
  const saved = db.vandays[key];
  const [f, setF] = useState(saved ?? { vanId, date: TODAY, driver: db.vans[vanId].driver, kmStart: 0, kmEnd: 0, cash: expected, note: "" });
  const diff = f.cash - expected;
  return (
    <div className="grid gap-4 sm:grid-cols-4">
      <Field label="السواق"><Input value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })} /></Field>
      <Field label="عداد البداية"><NumInput value={f.kmStart} onChange={(v) => setF({ ...f, kmStart: v })} /></Field>
      <Field label="عداد النهاية" hint={f.kmEnd > f.kmStart ? `${f.kmEnd - f.kmStart} كم` : undefined}><NumInput value={f.kmEnd} onChange={(v) => setF({ ...f, kmEnd: v })} /></Field>
      <Field label="الكاش المتسلّم"><NumInput value={f.cash} onChange={(v) => setF({ ...f, cash: v })} /></Field>
      <Field label="ملاحظات" className="sm:col-span-3"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <div className="flex items-end gap-3"><Button v="primary" className="flex-1" onClick={() => { act.put("vandays", key, f); toast("اتقفّل اليوم"); }}>{saved ? "تحديث التقفيل" : "حفظ التقفيل"}</Button></div>
      <p className={`text-[13px] sm:col-span-4 ${diff < 0 ? "font-bold text-bad" : diff > 0 ? "font-bold text-warn" : "text-ok"}`}>{diff === 0 ? "الكاش مطابق." : diff < 0 ? `عجز ${-diff} ج.م` : `زيادة ${diff} ج.م`}</p>
    </div>
  );
}
