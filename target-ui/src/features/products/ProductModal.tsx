import { useState } from "react";
import { Button, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import type { Packaging, Product } from "@/lib/types";

export function ProductModal({ id, onClose }: { id?: string; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const code = id ?? `p${String(Object.keys(db.products).length + 1).padStart(2, "0")}`;
  const [p, setP] = useState<Product>(id ? db.products[id] : { name: "", code, group: "lamp", perCarton: 50, factoryPrice: 0, wholesalePrice: 0, boxId: "", cartonId: "", opening: 0, minStock: 100, inStore: true, active: true });
  const set = (f: Partial<Product>) => setP({ ...p, ...f });
  const pk = (kind: Packaging["kind"]) => Object.entries(db.packaging).filter(([, k]) => k.kind === kind);
  return (
    <Modal wide title={id ? `تعديل ${p.name}` : "صنف جديد"} onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button>
      <Button v="primary" disabled={!p.name.trim() || p.perCarton <= 0} onClick={() => { if (id) act.put("products", id, p); else act.setProduct(code, p); toast("اتحفظ الصنف"); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="الاسم" className="sm:col-span-2"><Input autoFocus value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="المجموعة"><Select value={p.group} onChange={(e) => set({ group: e.target.value as Product["group"] })}><option value="lamp">لمبات</option><option value="panel">بلفونيرات</option><option value="other">أخرى</option></Select></Field>
        <Field label="قطع الكرتونة"><NumInput value={p.perCarton} onChange={(v) => set({ perCarton: v })} /></Field>
        <Field label="سعر المصنع"><NumInput value={p.factoryPrice} onChange={(v) => set({ factoryPrice: v })} /></Field>
        <Field label="سعر الجملة"><NumInput value={p.wholesalePrice} onChange={(v) => set({ wholesalePrice: v })} /></Field>
        <Field label="العلبة"><Select value={p.boxId} onChange={(e) => set({ boxId: e.target.value })}><option value="">بدون</option>{pk("box").map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</Select></Field>
        <Field label="الكرتونة"><Select value={p.cartonId} onChange={(e) => set({ cartonId: e.target.value })}><option value="">بدون</option>{pk("carton").map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</Select></Field>
        <Field label="رصيد افتتاحي"><NumInput value={p.opening} onChange={(v) => set({ opening: v })} /></Field>
        <Field label="حد التنبيه"><NumInput value={p.minStock} onChange={(v) => set({ minStock: v })} /></Field>
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={p.inStore} onChange={(e) => set({ inStore: e.target.checked })} /> يظهر في المتجر</label>
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={p.active} onChange={(e) => set({ active: e.target.checked })} /> شغّال (يظهر في الفواتير)</label>
      </div>
    </Modal>
  );
}

export function PackModal({ onClose }: { onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const [k, setK] = useState<Packaging>({ name: "", code: "", kind: "box", price: 0, opening: 0, minStock: 300 });
  return (
    <Modal title="خامة جديدة (علبة / كرتونة)" onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button>
      <Button v="primary" disabled={!k.name.trim()} onClick={() => { const id = `k${String(Object.keys(db.packaging).length + 1).padStart(2, "0")}`; act.put("packaging", id, { ...k, code: id }); toast("اتضافت الخامة"); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم" className="sm:col-span-2"><Input autoFocus value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} /></Field>
        <Field label="النوع"><Select value={k.kind} onChange={(e) => setK({ ...k, kind: e.target.value as Packaging["kind"] })}><option value="box">علبة</option><option value="carton">كرتونة</option></Select></Field>
        <Field label="السعر"><NumInput value={k.price} onChange={(v) => setK({ ...k, price: v })} /></Field>
        <Field label="رصيد افتتاحي"><NumInput value={k.opening} onChange={(v) => setK({ ...k, opening: v })} /></Field>
        <Field label="حد التنبيه"><NumInput value={k.minStock} onChange={(v) => setK({ ...k, minStock: v })} /></Field>
      </div>
    </Modal>
  );
}
