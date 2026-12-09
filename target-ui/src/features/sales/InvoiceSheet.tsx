import { Facets } from "@/components/Facets";
import { logoWhite } from "@/assets/images";
import { useDB } from "@/state/store";
import { dmy, fmt, fmt0, money } from "@/lib/format";
import { dueOf, invNet, invSub, locName, partyBalance } from "@/lib/rules";
import type { Invoice } from "@/lib/types";

const cell = "border border-[#DCE3EE] px-2 py-1.5";
/** A4 invoice template (docs/02 §14). Always light, printable through #print-sheet. */
export function InvoiceSheet({ id, inv }: { id: string; inv: Invoice }) {
  const { db } = useDB();
  const p = db.parties[inv.partyId], c = db.settings.company;
  const net = invNet(inv);
  const paid = Object.values(db.payments).filter((y) => y.invoiceId === id).reduce((s, y) => s + y.amount, 0);
  const left = net - paid;
  return (
    <div id="print-sheet" className="mx-auto max-w-[760px] overflow-hidden rounded-control border border-line bg-white text-[#0F1B33]">
      <div className="relative h-24 overflow-hidden text-white"><Facets seed={991} />
        <div className="relative flex h-full items-center justify-between px-6"><img src={logoWhite} alt="Target" className="h-10" />
          <div className="text-end"><div className="font-display text-[20px] font-extrabold">فاتورة بيع</div><div className="text-[12px] opacity-80">Sales Invoice</div></div></div></div>
      <div className="relative p-6 text-[13.5px]">
        {paid > 0 && <div className="absolute start-8 top-24 -rotate-12 rounded border-2 border-[#1C8A57] px-3 py-1 font-display text-[18px] font-extrabold text-[#1C8A57] opacity-70">{left > 0.009 ? "مدفوع جزء" : "مدفوعة"}</div>}
        <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>السادة: <b>{p?.name}</b>{p?.shop && ` · ${p.shop}`}</div><div>رقم الفاتورة: <b>{inv.no}</b></div>
          <div>{p?.area} {p?.address}</div><div>التاريخ: {dmy(inv.date)}</div>
          <div>الدفع: {inv.payType === "credit" ? `آجل حتى ${dmy(dueOf(db, inv))}` : "كاش"}</div><div>من: {locName(db, inv.location)}{inv.driver && ` · ${inv.driver}`}</div>
        </div>
        <table className="num w-full border-collapse"><thead><tr className="bg-[#F6F8FC] text-[12px] text-[#5B6884]">{["م", "الكود", "الصنف", "كراتين", "قطع", "سعر القطعة", "الإجمالي"].map((h) => <th key={h} className={`${cell} text-start`}>{h}</th>)}</tr></thead>
          <tbody>{inv.lines.map((l, k) => <tr key={k}><td className={cell}>{k + 1}</td><td className={cell}>{l.ref}</td><td className={cell}>{l.name}</td><td className={cell}>{l.cartons}</td><td className={cell}>{fmt0(l.qty)}</td><td className={cell}>{fmt(l.price)}</td><td className={`${cell} font-bold`}>{fmt(l.total)}</td></tr>)}</tbody></table>
        <div className="mr-auto mt-3 w-64 space-y-1 text-[13px]">
          <div className="flex justify-between"><span>إجمالي الأصناف</span><b className="num">{money(invSub(inv))}</b></div>
          {!!inv.discount && <div className="flex justify-between"><span>الخصم</span><b className="num">{money(inv.discount)}</b></div>}
          <div className="flex justify-between border-t border-[#DCE3EE] pt-1 text-[15px]"><span>الصافي</span><b className="num">{money(net)}</b></div>
          <div className="flex justify-between"><span>المدفوع</span><b className="num">{money(paid)}</b></div>
          <div className="flex justify-between"><span>الباقي</span><b className="num">{money(left)}</b></div>
          <div className="flex justify-between text-[#5B6884]"><span>رصيد الحساب الحالي</span><span className="num">{money(partyBalance(db, inv.partyId))}</span></div>
        </div>
        <p className="mt-6 text-[12px] text-[#5B6884]">{c.address} · {c.phone}{c.terms && ` · ${c.terms}`}</p>
        <div className="mt-8 flex justify-between text-[12px] text-[#5B6884]"><span>توقيع المستلم: ………………</span><span>ختم الشركة</span></div>
      </div>
    </div>
  );
}
