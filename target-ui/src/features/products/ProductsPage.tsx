import { useState } from "react";
import { Button, Card, Input, NumInput, PageHeader, Pill, Table, Td, Th } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { margin, profitPerPiece, unitCost } from "@/lib/rules";
import { fmt, money } from "@/lib/format";
import { productImage } from "@/lib/productImage";

const G = { lamp: "لمبات", panel: "بلفونيرات", other: "أخرى" } as const;
export function ProductsPage() {
  const { db, act } = useDB(); const toast = useToast();
  const [q, setQ] = useState("");
  const rows = Object.entries(db.products).filter(([, p]) => p.name.includes(q)).sort(([, a], [, b]) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="الأصناف والأسعار" sub="عدّل سعر المصنع أو الجملة في الجدول، واتحفظ لما تخرج من الخانة" actions={<Input className="w-56" placeholder="بحث في الأصناف" value={q} onChange={(e) => setQ(e.target.value)} />} />
      <Card flush>
        <Table><thead><tr><Th>الصنف</Th><Th n>في الكرتونة</Th><Th n>سعر المصنع</Th><Th n>التكلفة</Th><Th n>سعر الجملة</Th><Th n>ربح القطعة</Th><Th n>الهامش</Th><Th n>سعر الكرتونة</Th><Th>المتجر</Th></tr></thead><tbody>
          {rows.map(([id, p]) => {
            const m = margin(db, p);
            return (
              <tr key={id}>
                <Td><div className="flex items-center gap-3"><img src={productImage(p)} alt="" className="size-10 rounded-[8px] bg-[#1E2160] object-cover" /><div><div className="font-semibold">{p.name}</div><div className="text-[12px] text-muted">{G[p.group]} · <span className="ltr">{p.code}</span></div></div></div></Td>
                <Td n>{p.perCarton}</Td>
                <Td n><NumInput className="ms-auto w-24" value={p.factoryPrice} onChange={(v) => act.setProduct(id, { factoryPrice: v })} onBlur={() => toast("اتحفظ سعر المصنع")} /></Td>
                <Td n>{fmt(unitCost(db, p))}</Td>
                <Td n><NumInput className="ms-auto w-24" value={p.wholesalePrice} onChange={(v) => act.setProduct(id, { wholesalePrice: v })} onBlur={() => toast("اتحفظ سعر الجملة")} /></Td>
                <Td n className={profitPerPiece(db, p) >= 0 ? "text-ok font-semibold" : "text-bad font-semibold"}>{fmt(profitPerPiece(db, p))}</Td>
                <Td n><Pill v={m >= 0.15 ? "ok" : m >= 0 ? "warn" : "bad"}>{(m * 100).toFixed(0)}%</Pill></Td>
                <Td n>{money(p.wholesalePrice * p.perCarton)}</Td>
                <Td>{p.inStore ? <Pill v="info">ظاهر</Pill> : <Pill>مخفي</Pill>}</Td>
              </tr>);
          })}</tbody></Table>
      </Card>
      <div className="mt-3 flex justify-end"><Button v="accent" sm onClick={() => toast("الأسعار محفوظة")}>تحديث الأسعار</Button></div>
    </>
  );
}
