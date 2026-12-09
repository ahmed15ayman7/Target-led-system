import { useState } from "react";
import { Package, ArrowLeftRight, Factory, ClipboardCheck } from "lucide-react";
import { TransferModal, CountModal, SupplierInvoiceModal } from "./modals";
import { Bar, Button, Card, Chip, Empty, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { locations, packagingStock, stockAt, stockTotal, productList } from "@/lib/rules";
import { fmt0 } from "@/lib/format";
import { productImage } from "@/lib/productImage";

export function StockPage() {
  const { db } = useDB();
  const [loc, setLoc] = useState("all"); const [tab, setTab] = useState<"products" | "pack">("products");
  const [modal, setModal] = useState<"move" | "count" | "receive" | null>(null);
  const locs = locations(db);
  const prods = productList(db).filter(([, p]) => p.active);
  const q = (id: string) => (loc === "all" ? stockTotal(db, id) : stockAt(db, loc, id));
  const total = prods.reduce((s, [id]) => s + q(id), 0);
  const low = prods.filter(([id, p]) => q(id) < p.minStock).length;
  return (
    <>
      <PageHeader title="المخزن" sub="الرصيد بيتحسب من الحركات، مش متخزن" actions={<>
        <Button onClick={() => setModal("move")}><ArrowLeftRight size={16} /> تحويل</Button>
        <Button onClick={() => setModal("receive")}><Factory size={16} /> استلام من المصنع</Button>
        <Button onClick={() => setModal("count")}><ClipboardCheck size={16} /> جرد</Button></>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile lead label="إجمالي القطع" value={fmt0(total)} />
        <Tile label="عدد الأصناف" value={fmt0(prods.length)} />
        <Tile label="تحت حد التنبيه" tone={low ? "bad" : "good"} value={fmt0(low)} />
        <Tile label="علبة k01" value={fmt0(packagingStock(db, "k01"))} sub="علبة كاسة 7 وات" />
      </div>
      <div className="mb-4 mt-6 flex flex-wrap gap-2">
        <Chip active={tab === "products"} onClick={() => setTab("products")}>الأصناف</Chip>
        <Chip active={tab === "pack"} onClick={() => setTab("pack")}>العلب والكراتين</Chip>
        {tab === "products" && <><span className="mx-1 w-px bg-line" /><Chip active={loc === "all"} onClick={() => setLoc("all")}>الإجمالي</Chip>{locs.map((l) => <Chip key={l.id} active={loc === l.id} onClick={() => setLoc(l.id)}>{l.name}</Chip>)}</>}
      </div>
      <Card flush>
        {tab === "products" ? (
          prods.length ? <Table><thead><tr><Th>الصنف</Th>{loc === "all" && locs.map((l) => <Th key={l.id} n>{l.name}</Th>)}<Th n>قطع</Th><Th n>كراتين</Th><Th className="w-40">مقابل الحد</Th></tr></thead><tbody>
            {prods.sort(([a], [b]) => a.localeCompare(b)).map(([id, p]) => {
              const n = q(id), pct = p.minStock ? Math.min(78, (n / (p.minStock * 4)) * 100) : 40;
              return (
                <tr key={id}>
                  <Td><div className="flex items-center gap-3"><img src={productImage(p)} alt="" className="size-10 rounded-[8px] object-cover bg-[#1E2160]" /><div><div className="font-semibold">{p.name}</div><div className="text-[12px] text-muted"><span className="ltr">{p.code}</span></div></div></div></Td>
                  {loc === "all" && locs.map((l) => <Td key={l.id} n>{fmt0(stockAt(db, l.id, id))}</Td>)}
                  <Td n className="font-bold">{fmt0(n)} {n < p.minStock && <Pill v="bad" className="ms-1">ناقص</Pill>}</Td>
                  <Td n>{(n / p.perCarton).toFixed(1)}</Td>
                  <Td><Bar pct={pct} low={n < p.minStock} /></Td>
                </tr>);
            })}</tbody></Table> : <Empty icon={<Package />} title="مفيش أصناف" />
        ) : (
          <Table><thead><tr><Th>الخامة</Th><Th>النوع</Th><Th n>المتاح</Th><Th n>حد التنبيه</Th></tr></thead><tbody>
            {Object.entries(db.packaging).map(([id, k]) => { const n = packagingStock(db, id); return <tr key={id}><Td><span className="ltr text-muted">{id}</span> · {k.name}</Td><Td><Pill v={k.kind === "box" ? "info" : "acc"}>{k.kind === "box" ? "علبة" : "كرتونة"}</Pill></Td><Td n className="font-bold">{fmt0(n)}{n < k.minStock && <Pill v="bad" className="ms-1">ناقص</Pill>}</Td><Td n>{fmt0(k.minStock)}</Td></tr>; })}
          </tbody></Table>
        )}
      </Card>
      {modal === "move" && <TransferModal from={loc === "all" ? "main" : loc} onClose={() => setModal(null)} />}
      {modal === "receive" && <SupplierInvoiceModal kind="factory" onClose={() => setModal(null)} />}
      {modal === "count" && <CountModal pack={tab === "pack"} loc={loc === "all" ? "main" : loc} onClose={() => setModal(null)} />}
    </>
  );
}
