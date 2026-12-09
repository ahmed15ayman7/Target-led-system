import { Receipt, CreditCard, Wallet, Download, MapPin, Truck, AlertCircle, ArrowLeft } from "lucide-react";
import { Button, Card, Pill, PageHeader, Tile, Empty } from "@/components/ui";
import { useDB } from "@/state/store";
import { useDialogs } from "@/state/dialogs";
import { dayData, customers, openInvoices, partyBalance, stockAt, stockTotal, invNet, live } from "@/lib/rules";
import { dayName, dmy, fmt0, money, r2, TODAY } from "@/lib/format";
import { go } from "@/lib/router";

export function HomePage() {
  const { db } = useDB(); const dlg = useDialogs();
  const d = dayData(db, TODAY), m = dayData(db, TODAY.slice(0, 8) + "01", TODAY);
  const overdue = customers(db).filter(([id]) => openInvoices(db, id).some((o) => o.overdue));
  const notDelivered = Object.values(db.invoices).filter((i) => i.type === "sale" && live(i) && i.status !== "delivered").length;
  const lowStock = Object.entries(db.products).filter(([id, p]) => p.active && stockTotal(db, id) < p.minStock);
  const owedSuppliers = Object.entries(db.parties).filter(([, p]) => p.type !== "customer").reduce((s, [id]) => s + partyBalance(db, id), 0);
  const owedToUs = customers(db).reduce((s, [id]) => s + Math.max(0, partyBalance(db, id)), 0);
  const gross = r2(m.sales - m.cost);
  const attention = [
    overdue.length && { tone: "bad" as const, tag: "آجل متأخر", text: `${overdue.length} عميل عدّى ميعاد السداد`, sub: overdue.map(([, p]) => p.name).join("، "), to: "credit" },
    notDelivered && { tone: "warn" as const, tag: "توزيع", text: `${notDelivered} فاتورة لسه ماتسلّمتش`, sub: "جديدة أو مع المندوب", to: "sales" },
    lowStock.length && { tone: "acc" as const, tag: "نواقص", text: `${lowStock.length} صنف تحت حد التنبيه`, sub: lowStock.slice(0, 3).map(([, p]) => p.name).join("، "), to: "stock" },
  ].filter(Boolean) as { tone: "bad" | "warn" | "acc"; tag: string; text: string; sub: string; to: string }[];

  return (
    <>
      <PageHeader title={`${dayName(TODAY)} ${dmy(TODAY)}`} sub="ملخص النهارده والشهر"
        actions={<>
          <Button v="primary" onClick={() => dlg.invoice()}><Receipt size={16} /> فاتورة بيع</Button>
          <Button onClick={() => dlg.payment()}><CreditCard size={16} /> تحصيل من عميل</Button>
          <Button onClick={() => dlg.expense()}><Wallet size={16} /> مصروف</Button>
          <Button onClick={() => go("vans")}><Download size={16} /> تحميل العربية</Button>
          <Button onClick={() => go("vans")}><MapPin size={16} /> حركة للعربية</Button>
        </>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile lead label="مبيعات النهارده" value={money(d.sales)} sub={`كاش ${fmt0(d.cash)} · آجل ${fmt0(d.credit)}`} />
        <Tile label="انحصّل النهارده" value={money(d.collected)} sub={`${Object.values(db.payments).filter((y) => y.date === TODAY && db.parties[y.partyId]?.type === "customer").length} عملية تحصيل`} />
        <Tile label="مصاريف النهارده" value={money(d.expenses)} sub={`${Object.values(db.expenses).filter((e) => e.date === TODAY).length} بند`} />
        <Tile label="صافي نقدية النهارده" tone={d.netCash >= 0 ? "good" : "bad"} value={money(d.netCash)} sub="التحصيل ناقص المصاريف" />
      </div>

      <h2 className="mb-3 mt-8 font-display text-[16px] font-bold text-muted">الشهر ده</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="مبيعات الشهر" value={money(m.sales)} sub={`${m.invoices} فاتورة`} />
        <Tile label="مجمل الربح" value={m.costUnknown ? "غير معروف" : money(gross)} sub={m.costUnknown ? "فيه صنف من غير سعر تغليف" : "بعد تكلفة المصنع والتغليف"} />
        <Tile label="مصاريف الشهر" value={money(m.expenses)} />
        <Tile label="صافي الربح" tone={m.costUnknown ? undefined : gross - m.expenses >= 0 ? "good" : "bad"} value={m.costUnknown ? "غير معروف" : money(gross - m.expenses)} sub="بعد المصاريف" />
        <Tile label="ليك عند العملاء" tone="accent" value={money(owedToUs)} />
        <Tile label="عليك للمصنع والموردين" value={money(owedSuppliers)} />
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Card title="محتاج انتباهك" flush>
          {attention.length ? attention.map((a) => (
            <div key={a.tag} className="flex items-center gap-3 border-t border-line-2 px-5 py-3.5 first:border-0">
              <Pill v={a.tone}><AlertCircle size={12} />{a.tag}</Pill>
              <div className="min-w-0 flex-1"><div className="font-semibold">{a.text}</div><div className="truncate text-[12.5px] text-muted">{a.sub}</div></div>
              <Button sm onClick={() => go(a.to)}>تابع <ArrowLeft size={14} /></Button>
            </div>
          )) : <Empty icon={<AlertCircle />} title="كله تمام" hint="مفيش حاجة محتاجة متابعة دلوقتي." />}
        </Card>
        <Card title="العربيات النهارده" actions={<Button v="ghost" sm onClick={() => go("vans")}>التفاصيل</Button>} flush>
          {Object.entries(db.vans).map(([id, v]) => {
            const pcs = Object.keys(db.products).reduce((s, pid) => s + Math.max(0, stockAt(db, id, pid)), 0);
            const vs = Object.values(db.invoices).filter((i) => i.location === id && i.date === TODAY && live(i)).reduce((s, i) => s + invNet(i), 0);
            return (
              <div key={id} className="flex items-center gap-3 border-t border-line-2 px-5 py-3.5 first:border-0">
                <span className="grid size-10 place-items-center rounded-control bg-info-bg text-brand dark:text-link"><Truck size={18} /></span>
                <div className="flex-1"><div className="font-semibold">{v.name} <span className="text-[12.5px] font-normal text-muted">· {v.driver}</span></div><div className="text-[12.5px] text-muted">{fmt0(pcs)} قطعة على العربية · مبيعات النهارده {money(vs)}</div></div>
                <Button sm onClick={() => go("vans")}>افتح</Button>
              </div>
            );
          })}
        </Card>
      </div>
    </>
  );
}
