import { useState } from "react";
import { ClipboardPaste, ShoppingCart } from "lucide-react";
import { Button, Card, Empty, PageHeader, Pill } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { useToast } from "@/state/toast";
import { parseOrder } from "@/lib/orders";
import { phoneUi } from "@/lib/format";
import type { Order } from "@/lib/types";

const ST = { new: ["جديد", "info"], converted: ["اتحوّل لفاتورة", "ok"], cancelled: ["ملغي", "bad"] } as const;

export function OrdersPage() {
  const { db, act } = useDB(); const dlg = useDialogs(); const toast = useToast();
  const [text, setText] = useState("");
  const orders = Object.values(db.orders).reverse();

  const read = () => {
    const o = parseOrder(text);
    if (!o) return toast("مش قادر أقرا الرسالة. اتأكد إنها بنفس صيغة المتجر.");
    if (db.orders[o.code]) return toast("الطلب ده متسجّل قبل كده.");
    act.addOrder(o); setText(""); toast(`اتسجّل الطلب ${o.code}`);
  };
  /** match a customer by phone, create one if missing, then open a pre-filled invoice */
  const convert = (o: Order) => {
    const found = Object.entries(db.parties).find(([, p]) => p.type === "customer" && phoneUi(p.phone) === phoneUi(o.phone));
    const id = found?.[0] ?? act.addParty({ name: o.name || "عميل من المتجر", type: "customer", phone: o.phone, area: o.area, opening: 0 });
    dlg.invoice(id, { orderId: o.code, lines: o.lines });
  };

  return (
    <>
      <PageHeader title="طلبات المتجر" sub="الصق رسالة الواتساب وهتتسجّل لوحدها" />
      <Card title="لصق رسالة" actions={<Button v="primary" sm disabled={!text.trim()} onClick={read}><ClipboardPaste size={14} /> اقرا وسجّل</Button>}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={"طلب جديد من متجر تارجت\nكود الطلب: T-XXXXXXX\n…"}
          className="w-full rounded-control border border-line bg-surface p-3 text-[14px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
      </Card>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {orders.map((o) => (
          <Card key={o.code} title={<span className="flex items-center gap-2"><span className="ltr">{o.code}</span><Pill v={ST[o.status][1]}>{ST[o.status][0]}</Pill></span>}
            actions={o.status === "new" && <><Button sm v="danger" onClick={() => act.setOrder(o.code, { status: "cancelled" })}>إلغاء</Button><Button sm v="primary" onClick={() => convert(o)}>حوّل لفاتورة</Button></>}>
            <div className="text-[14px]"><b>{o.name}</b> · <span className="ltr">{o.phone}</span> · {o.area}</div>
            <ul className="mt-2 space-y-1 text-[13.5px] text-muted">{o.lines.map((l) => <li key={l.ref}>{db.products[l.ref]?.name ?? l.ref} × {l.cartons} كرتونة</li>)}</ul>
            {o.note && <p className="mt-2 text-[13px]">ملاحظات: {o.note}</p>}
          </Card>))}
      </div>
      {!orders.length && <Card className="mt-5"><Empty icon={<ShoppingCart />} title="مفيش طلبات لسه" hint="لما عميل يبعت طلب من المتجر، الصق الرسالة فوق وهتظهر هنا." /></Card>}
    </>
  );
}
