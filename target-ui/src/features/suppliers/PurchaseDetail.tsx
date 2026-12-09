import { useState } from "react";
import { Check, Copy, Undo2, Wallet } from "lucide-react";
import { PaymentModal } from "@/features/customers/PaymentModal";
import { Button, Card, Empty, PageHeader, Pill, Table, Td, Th, Tile } from "@/components/ui";
import { useDB } from "@/state/store";
import { useSession } from "@/state/session";
import { useToast } from "@/state/toast";
import { invNet, METHOD_LABEL, partyBalance, purchaseMessage } from "@/lib/rules";
import { go } from "@/lib/router";
import { dmy, money, r2 } from "@/lib/format";

export function PurchaseDetail({ id }: { id?: string }) {
  const { db, act } = useDB(); const toast = useToast(); const role = useSession()?.role;
  const [pay, setPay] = useState(false);
  const inv = id ? db.invoices[id] : undefined;
  if (!inv || inv.type === "sale") return <Empty icon={<Wallet />} title="الفاتورة مش موجودة" />;
  const party = db.parties[inv.partyId], factory = inv.type === "factory";
  const payments = Object.entries(db.payments).filter(([, y]) => y.invoiceId === id);
  const paid = payments.reduce((s, [, y]) => s + y.amount, 0), net = invNet(inv);
  const confirmed = !factory || inv.receivedConfirmed !== false;
  const canConfirm = role === "owner" || role === "warehouse";
  const setConfirm = (on: boolean) => act.put("invoices", id!, { ...inv,
    receivedConfirmed: on, receivedAt: on ? new Date().toISOString() : undefined, receivedBy: on ? role : undefined,
    // confirming without counting means "all of it arrived"; undoing returns to the ordered qty
    lines: inv.lines.map((l) => ({ ...l, received: on ? l.received ?? l.qty : undefined })) });
  const setReceived = (i: number, v: number) => act.put("invoices", id!, { ...inv, lines: inv.lines.map((l, k) => (k === i ? { ...l, received: v } : l)) });
  const copy = async () => { try { await navigator.clipboard.writeText(purchaseMessage(db, id!, "تارجت")); toast("اتنسخت رسالة الفاتورة"); } catch { toast("المتصفح منع النسخ"); } };
  return (
    <>
      <PageHeader title={`فاتورة شراء ${inv.no}`} sub={`${dmy(inv.date)} · ${factory ? "مصنع" : "تغليف"}`} actions={<>
        <Button onClick={() => go("suppliers")}>رجوع</Button>
        <Button onClick={copy}><Copy size={16} /> نسخ رسالة</Button>
        {factory && canConfirm && (confirmed ? <Button onClick={() => setConfirm(false)}><Undo2 size={16} /> إلغاء التأكيد</Button> : <Button v="primary" onClick={() => setConfirm(true)}><Check size={16} /> تأكيد الاستلام</Button>)}
        <Button v="primary" onClick={() => setPay(true)}><Wallet size={16} /> دفعة</Button></>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile lead label="الإجمالي" value={money(net)} />
        <Tile label="المدفوع" tone="good" value={money(paid)} />
        <Tile label="الباقي على الفاتورة" tone={net - paid > 0 ? "bad" : "good"} value={money(r2(net - paid))} />
        <Tile label={`مستحق لـ ${party?.name ?? ""}`} value={money(partyBalance(db, inv.partyId))} />
      </div>
      {factory && <p className="mt-3 text-[13px]">{confirmed ? <Pill v="ok">الاستلام مؤكد</Pill> : <Pill v="warn">لسه ما اتأكدش — مش داخل المخزون</Pill>}</p>}
      <Card className="mt-4" title="الأصناف" flush>
        <Table><thead><tr><Th>الصنف</Th><Th n>كراتين</Th><Th n>الكمية</Th>{factory && <Th n>المستلم فعلاً</Th>}<Th n>السعر</Th><Th n>الإجمالي</Th></tr></thead><tbody>
          {inv.lines.map((l, i) => (
            <tr key={i}><Td>{l.name}</Td><Td n>{l.cartons || "—"}</Td><Td n>{l.qty}</Td>
              {factory && <Td n>{confirmed && canConfirm ? <input aria-label="المستلم فعلاً" type="number" min={0} className="num w-20 rounded border border-line bg-surface px-2 py-1 text-end" value={l.received ?? l.qty} onChange={(e) => setReceived(i, Math.max(0, +e.target.value || 0))} /> : confirmed ? (l.received ?? l.qty) : "—"}</Td>}
              <Td n>{money(l.price)}</Td><Td n className="font-bold">{money(l.total)}</Td></tr>))}
        </tbody></Table>
      </Card>
      <Card className="mt-4" title="المدفوعات على الفاتورة" flush>
        {payments.length === 0 ? <Empty icon={<Wallet />} title="لسه مفيش دفعات على الفاتورة دي" /> :
          <Table><thead><tr><Th>التاريخ</Th><Th>الطريقة</Th><Th>المرجع</Th><Th n>المبلغ</Th></tr></thead><tbody>
            {payments.map(([k, y]) => <tr key={k}><Td>{dmy(y.date)}</Td><Td>{y.method}</Td><Td>{y.reference ?? "—"}</Td><Td n className="font-bold text-ok">{money(y.amount)}</Td></tr>)}
          </tbody></Table>}
      </Card>
      {party?.methods?.length ? <Card className="mt-4" title="تحويلات المورد">
        <ul className="space-y-1 text-[14px]">{party.methods.map((m, i) => <li key={i}>{METHOD_LABEL[m.method]}: <b dir="ltr" className="num">{m.number}</b></li>)}</ul></Card> : null}
      {pay && <PaymentModal suppliers partyId={inv.partyId} invoiceId={id} onClose={() => setPay(false)} />}
    </>
  );
}
