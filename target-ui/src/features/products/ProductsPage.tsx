import { useState } from "react";
import { Pencil, Plus, Check } from "lucide-react";
import { Button, Card, Input, NumInput, PageHeader, Pill, Table, Td, Th } from "@/components/ui";
import { useDB } from "@/state/store";
import { useSession } from "@/state/session";
import { useToast } from "@/state/toast";
import { useAutosave } from "@/lib/useAutosave";
import { costParts, margin, productList, profitPerPiece } from "@/lib/rules";
import { fmt, money } from "@/lib/format";
import { productImage } from "@/lib/productImage";
import { ProductModal, PackModal } from "./ProductModal";

const G = { lamp: "لمبات", panel: "بلفونيرات", other: "أخرى" } as const;

/**
 * His price list: code, product, pieces/carton, factory price, box, carton, packaging per piece, cost,
 * wholesale, profit (% of COST), carton price. Four typed numbers save themselves in the background;
 * box and carton prices belong to the packaging item, so every product using it moves with it.
 * Unknown packaging shows "غير معروف", never a quiet zero.
 */
export function ProductsPage() {
  const { db, act } = useDB(); const toast = useToast(); const auto = useAutosave();
  const canEdit = ["owner", "accountant"].includes(useSession()!.role);
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<string | "new" | "pack" | null>(null);
  const rows = productList(db).filter(([, p]) => p.name.includes(q) || p.code.includes(q));
  const unknown = rows.filter(([, p]) => !costParts(db, p).known).length;

  const cell = (key: string, value: number | undefined, save: (v: number) => void, w = 80) => (
    <NumInput className="ms-auto" style={{ width: w }} value={value || undefined} title="اكتب السعر، بيتحفظ لوحده"
      onChange={(v) => auto.schedule(key, () => v >= 0 && save(v))} onBlur={(e) => { const v = parseFloat(e.target.value.replace(/[^\d.]/g, "")); if (!Number.isNaN(v)) auto.flush(key, () => save(v)); else auto.cancel(key); }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
  );
  const packCell = (id: string) => {
    const k = db.packaging[id];
    return k ? (canEdit ? cell("pk" + id, k.price, (v) => act.put("packaging", id, { ...k, price: v }), 70) : fmt(k.price)) : <span className="text-[12px] text-muted">مش مربوط بتغليف</span>;
  };

  return (
    <>
      <PageHeader title="الأصناف والأسعار" sub="كل رقم بتكتبه بيتحفظ لوحده في الخلفية"
        actions={<><Input className="w-48" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
          {canEdit && <><Button onClick={() => setModal("pack")}><Plus size={16} /> خامة</Button><Button v="primary" onClick={() => setModal("new")}><Plus size={16} /> صنف جديد</Button></>}</>} />
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[13px] text-muted">
        <Pill v="mute">{auto.savedAt ? `اتحفظ ${auto.savedAt}` : "الحفظ لوحده"}</Pill>
        <span>تكلفة القطعة = سعر المصنع + سعر العلبة + (سعر الكرتونة ÷ قطع الكرتونة). الربح نسبة من التكلفة.</span>
        {unknown > 0 && <Pill v="warn">{unknown} صنف من غير سعر تغليف</Pill>}
      </div>
      <Card flush>
        <Table><thead><tr><Th>كود</Th><Th>الصنف</Th><Th n>قطعة/كرتونة</Th>{canEdit && <><Th n>سعر المصنع</Th><Th n>سعر العلبة</Th><Th n>سعر الكرتونة (تغليف)</Th><Th n>تغليف/قطعة</Th><Th n>التكلفة</Th></>}<Th n>سعر الجملة للقطعة</Th>{canEdit && <Th n>ربح القطعة</Th>}<Th n>سعر الكرتونة</Th><Th /></tr></thead><tbody>
          {rows.map(([id, p]) => {
            const c = costParts(db, p), profit = profitPerPiece(db, p), m = margin(db, p);
            return (
              <tr key={id}>
                <Td><span className="ltr text-muted">{p.code}</span></Td>
                <Td><div className="flex items-center gap-3"><img src={productImage(p)} alt="" className="size-10 shrink-0 rounded-[8px] bg-[#1E2160] object-cover" /><div><div className="font-semibold">{p.name}</div><div className="text-[12px] text-muted">{G[p.group]}{p.inStore && " · في المتجر"}{!p.active && " · موقوف"}</div></div></div></Td>
                <Td n>{p.perCarton}</Td>
                {canEdit && <>
                  <Td n>{cell(id + "f", p.factoryPrice, (v) => act.setPrice(id, "factory", v))}</Td>
                  <Td n>{p.boxId ? packCell(p.boxId) : <span className="text-[12px] text-muted">مش مربوط</span>}</Td>
                  <Td n>{p.cartonId ? packCell(p.cartonId) : <span className="text-[12px] text-muted">مش مربوط</span>}</Td>
                  <Td n>{c.share !== null ? fmt(c.share) : <Pill v="warn">غير معروف</Pill>}</Td>
                  <Td n className="font-bold">{c.unit !== null ? fmt(c.unit) : "—"}</Td></>}
                <Td n>
                  {canEdit ? cell(id + "w", p.wholesalePrice, (v) => act.setPrice(id, "wholesale", v)) : fmt(p.wholesalePrice)}
                  {canEdit && p.priceConfirmed === false && <button title="السعر لسه مؤقت، دوس عشان تأكده" onClick={() => { act.setPrice(id, "wholesale", p.wholesalePrice, { confirmed: true, source: "owner-confirmed" }); toast("اتأكد السعر"); }} className="mt-1 block"><Pill v="warn" className="cursor-pointer"><Check size={11} />مؤقت · أكّد</Pill></button>}
                </Td>
                {canEdit && <Td n>{profit !== null ? <Pill v={profit >= 0 ? "ok" : "bad"}>{fmt(profit)}{m !== null && ` · ${Math.round(m * 100)}%`}</Pill> : <Pill v="warn">غير معروف</Pill>}</Td>}
                <Td n>{p.wholesalePrice ? money(p.wholesalePrice * p.perCarton) : "—"}</Td>
                <Td>{canEdit && <button aria-label="تعديل" onClick={() => setModal(id)} className="rounded p-2 text-muted hover:bg-surface-2"><Pencil size={15} /></button>}</Td>
              </tr>);
          })}</tbody></Table>
      </Card>
      {modal === "pack" && <PackModal onClose={() => setModal(null)} />}
      {modal && modal !== "pack" && <ProductModal id={modal === "new" ? undefined : modal} onClose={() => setModal(null)} />}
    </>
  );
}
