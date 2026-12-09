import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { fmt0, money, r2, TODAY } from "@/lib/format";
import { locations, packagingStock, stockAt } from "@/lib/rules";
import type { InvoiceLine } from "@/lib/types";

const sorted = <T,>(o: Record<string, T>) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));

/** Load / return / move between locations (docs/02 §9). */
export function TransferModal({ from: f0 = "main", to: t0, onClose }: { from?: string; to?: string; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const locs = locations(db);
  const [from, setFrom] = useState(f0); const [to, setTo] = useState(t0 ?? locs.find((l) => l.id !== f0)?.id ?? "main");
  const [date, setDate] = useState(TODAY);
  const [lines, setLines] = useState<{ ref: string; cartons: number }[]>([]);
  const prods = sorted(db.products).filter(([, p]) => p.active);
  const q = (ref: string, c: number) => Math.round(c * db.products[ref].perCarton);
  const returnAll = () => setLines(prods.map(([ref, p]) => ({ ref, cartons: stockAt(db, from, ref) / p.perCarton })).filter((l) => l.cartons > 0));
  const bad = lines.some((l) => q(l.ref, l.cartons) > stockAt(db, from, l.ref));
  return (
    <Modal wide title="تحويل بضاعة" onClose={onClose} footer={<>
      <Button onClick={onClose}>رجوع</Button>
      <Button v="primary" disabled={!lines.length || from === to} onClick={() => {
        act.put("transfers", null, { date, from, to, lines: lines.map((l) => ({ ref: l.ref, name: db.products[l.ref].name, cartons: l.cartons, qty: q(l.ref, l.cartons) })), createdAt: `${date}T${new Date().toTimeString().slice(0, 5)}:00` });
        toast("اتسجّل التحويل"); onClose();
      }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="من"><Select value={from} onChange={(e) => setFrom(e.target.value)}>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
        <Field label="إلى"><Select value={to} onChange={(e) => setTo(e.target.value)}>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
        <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <div className="mt-4 space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <Select value={l.ref} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, ref: e.target.value } : x)))}>{prods.map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</Select>
            <NumInput className="w-24" aria-label="كراتين" value={l.cartons} onChange={(v) => setLines(lines.map((x, k) => (k === i ? { ...x, cartons: v } : x)))} />
            <span className="w-44 shrink-0 text-[12.5px] text-muted">= {fmt0(q(l.ref, l.cartons))} قطعة · متاح {fmt0(stockAt(db, from, l.ref))}</span>
            <button aria-label="حذف" onClick={() => setLines(lines.filter((_, k) => k !== i))} className="rounded p-2 text-muted hover:bg-bad-bg hover:text-bad"><Trash2 size={16} /></button>
          </div>))}
        {!lines.length && <p className="py-4 text-center text-[13.5px] text-muted">ضيف أصناف أو دوس "رجّع الكل" لو بترجّع اللي على العربية.</p>}
      </div>
      <div className="mt-3 flex gap-2"><Button sm onClick={() => setLines([...lines, { ref: prods[0][0], cartons: 1 }])}><Plus size={14} /> صنف</Button>{from !== "main" && <Button sm onClick={returnAll}>رجّع الكل</Button>}</div>
      {bad && <p className="mt-3 rounded-control bg-warn-bg px-3 py-2 text-[13px] text-warn">في سطر أكبر من المتاح في المكان ده.</p>}
    </Modal>
  );
}

/** Physical count → one adjustment per changed row (docs/02 §3). */
export function CountModal({ pack, loc, onClose }: { pack: boolean; loc: string; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const items = pack ? sorted(db.packaging).map(([id, k]) => ({ id, name: k.name, now: packagingStock(db, id) })) : sorted(db.products).filter(([, p]) => p.active).map(([id, p]) => ({ id, name: p.name, now: stockAt(db, loc, id) }));
  const [real, setReal] = useState<Record<string, number>>({});
  const changed = items.filter((i) => real[i.id] != null && real[i.id] !== i.now);
  return (
    <Modal title="جرد" onClose={onClose} footer={<><Button onClick={onClose}>رجوع</Button>
      <Button v="primary" disabled={!changed.length} onClick={() => { changed.forEach((i) => act.put("adjustments", null, { date: TODAY, kind: pack ? "pack" : "product", ref: i.id, loc: pack ? undefined : loc, delta: real[i.id] - i.now, reason: "جرد" })); toast(`اتسجّلت ${changed.length} تسوية`); onClose(); }}>حفظ الجرد</Button></>}>
      <p className="mb-3 text-[13px] text-muted">اكتب العدد الفعلي بس للأصناف اللي فيها فرق. السيستم بيسجّل حركة تسوية بالفرق.</p>
      <div className="space-y-1.5">{items.map((i) => (
        <div key={i.id} className="flex items-center gap-3 text-[14px]"><span className="flex-1">{i.name}</span><span className="num w-20 text-end text-muted">{fmt0(i.now)}</span>
          <NumInput className="w-24" placeholder="فعلي" value={real[i.id]} onChange={(v) => setReal({ ...real, [i.id]: v })} />
          <span className={`num w-14 text-end text-[12.5px] ${real[i.id] != null && real[i.id] !== i.now ? "font-bold text-warn" : "text-transparent"}`}>{real[i.id] != null ? real[i.id] - i.now : 0}</span></div>))}</div>
    </Modal>
  );
}

/** Factory receipt (into the main store) or packaging purchase invoice. */
export function SupplierInvoiceModal({ kind, onClose }: { kind: "factory" | "pack"; onClose: () => void }) {
  const { db, act } = useDB(); const toast = useToast();
  const parties = Object.entries(db.parties).filter(([, p]) => p.type === (kind === "factory" ? "factory" : "supplier"));
  const catalog = kind === "factory" ? sorted(db.products).map(([id, p]) => [id, p.name, p.factoryPrice, p.perCarton] as const) : sorted(db.packaging).map(([id, k]) => [id, k.name, k.price, 1] as const);
  const [partyId, setParty] = useState(parties[0]?.[0] ?? ""); const [date, setDate] = useState(TODAY);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const mk = (ref: string): InvoiceLine => { const c = catalog.find((x) => x[0] === ref)!; return { ref, name: c[1], cartons: 0, qty: c[3], price: c[2], total: r2(c[3] * c[2]) }; };
  const patch = (i: number, f: Partial<InvoiceLine>) => setLines(lines.map((l, k) => { if (k !== i) return l; const n = f.ref ? mk(f.ref) : { ...l, ...f }; if (kind === "factory" && "cartons" in f && f.cartons) n.qty = f.cartons * (db.products[n.ref]?.perCarton ?? 1); n.total = r2(n.qty * n.price); return n; }));
  const total = r2(lines.reduce((s, l) => s + l.total, 0));
  return (
    <Modal wide title={kind === "factory" ? "استلام من المصنع" : "فاتورة تغليف"} onClose={onClose} footer={<>
      <span className="me-auto text-[13px] text-muted">الإجمالي <b className="num font-display text-[18px] text-ink">{money(total)}</b></span>
      <Button onClick={onClose}>رجوع</Button>
      <Button v="primary" disabled={!lines.length || !partyId} onClick={() => { const no = `${kind === "factory" ? "F" : "K"}-${String(Object.values(db.invoices).filter((i) => i.type === kind).length + 1).padStart(4, "0")}`; act.put("invoices", null, { type: kind, no, date, partyId, location: "main", lines, status: "new", ...(kind === "factory" ? { receivedConfirmed: false } : {}) }); toast(`اتحفظت فاتورة ${no}`); onClose(); }}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الجهة"><Select value={partyId} onChange={(e) => setParty(e.target.value)}>{parties.map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</Select></Field>
        <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <div className="mt-4 space-y-2">{lines.map((l, i) => (
        <div key={i} className="flex items-center gap-2"><Select value={l.ref} onChange={(e) => patch(i, { ref: e.target.value })}>{catalog.map((c) => <option key={c[0]} value={c[0]}>{c[1]}</option>)}</Select>
          {kind === "factory" && <NumInput className="w-20" aria-label="كراتين" value={l.cartons} onChange={(v) => patch(i, { cartons: v })} />}
          <NumInput className="w-24" aria-label="كمية" value={l.qty} onChange={(v) => patch(i, { qty: v })} /><NumInput className="w-24" aria-label="سعر" value={l.price} onChange={(v) => patch(i, { price: v })} />
          <b className="num w-24 text-end text-[13px]">{money(l.total)}</b><button aria-label="حذف" onClick={() => setLines(lines.filter((_, k) => k !== i))} className="rounded p-2 text-muted hover:bg-bad-bg hover:text-bad"><Trash2 size={16} /></button></div>))}</div>
      <Button sm className="mt-3" onClick={() => setLines([...lines, mk(catalog[0][0])])}><Plus size={14} /> سطر</Button>
    </Modal>
  );
}
