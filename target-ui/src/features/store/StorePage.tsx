import { productList } from "@/lib/rules";
import { useEffect, useMemo, useState } from "react";
import { Search, ShoppingCart, Minus, Plus, MessageCircle, Copy, ShieldCheck, Truck, Boxes, ArrowRight } from "lucide-react";
import { Facets } from "@/components/Facets";
import { Button, Chip, Field, Input, Modal, Pill } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { iso, lineup, logoWhite } from "@/assets/images";
import { fmt0, money, toNum, waLink } from "@/lib/format";
import { productImage, watt } from "@/lib/productImage";

const stored = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || "{}") }; } catch { return d; } };

export function StorePage() {
  const { db } = useDB(); const toast = useToast();
  const [g, setG] = useState<"all" | "lamp" | "panel" | "other">("all");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, number>>(() => stored("tg-cart", {}));
  const [review, setReview] = useState(false);
  const [cust, setCust] = useState(() => stored("tg-info", { name: "", phone: "", area: "", note: "" }));
  useEffect(() => { try { localStorage.setItem("tg-cart", JSON.stringify(cart)); localStorage.setItem("tg-info", JSON.stringify(cust)); } catch { /* ignore */ } }, [cart, cust]);

  const items = useMemo(() => productList(db).filter(([, p]) => p.inStore && p.active && p.wholesalePrice > 0 && (g === "all" || p.group === g) && (p.name + watt(p)).includes(q)), [db, g, q]);
  const lines = Object.entries(cart).filter(([, c]) => c > 0).map(([id, c]) => ({ id, c, p: db.products[id] }));
  const cartons = lines.reduce((s, l) => s + l.c, 0);
  const total = lines.reduce((s, l) => s + l.c * l.p.perCarton * l.p.wholesalePrice, 0);
  const code = useMemo(() => "T-" + Math.random().toString(36).slice(2, 9).toUpperCase(), []);
  const set = (id: string, n: number) => setCart((c) => ({ ...c, [id]: Math.max(0, n) }));

  /** exact format from docs/02-business-rules.md §12 — the admin paste-parser depends on it */
  const message = [
    "طلب جديد من متجر تارجت", `كود الطلب: ${code}`, `الاسم: ${cust.name}`, `الموبايل: ${cust.phone}`, `المنطقة: ${cust.area}`, "—————",
    ...lines.map((l) => `[${l.id}] ${l.p.name} × ${l.c} كرتونة`), "—————", `إجمالي تقريبي: ${fmt0(total)} ج.م`, `ملاحظات: ${cust.note}`,
  ].join("\n");
  const ready = lines.length > 0 && cust.name.trim() && cust.phone.trim();

  return (
    <div className="min-h-screen bg-bg pb-28">
      <section className="relative overflow-hidden text-white">
        <Facets seed={7731} />
        <div className="relative mx-auto max-w-[1180px] px-5 pt-6">
          <div className="flex items-center justify-between"><img src={logoWhite} alt="Target" className="h-11 sm:h-14" /><img src={iso} alt="ISO 9001" className="w-28 sm:w-40" /></div>
          <div className="mt-8 max-w-xl sm:mt-10">
            <h1 className="font-display text-[30px] font-extrabold leading-[1.2] sm:text-[44px]">لمبات وبلفونيرات<br /><span className="text-accent">تارجت</span> بالجملة</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-white/85 sm:text-[16px]">اكتب عدد الكراتين لكل صنف، وابعت الطلب على واتساب، وإحنا نأكد معاك السعر والتوصيل.</p>
            <div className="mt-4 flex flex-wrap gap-2">{[[Boxes, "البيع بالكرتونة"], [Truck, "توصيل للتجار"], [ShieldCheck, "ضمان سنتين"]].map(([I, t]) => { const Ic = I as typeof Boxes; return <span key={t as string} className="flex items-center gap-1.5 rounded-full border border-white/35 bg-white/10 px-3.5 py-1.5 text-[13px] backdrop-blur"><Ic size={14} />{t as string}</span>; })}</div>
          </div>
          <img src={lineup} alt="منتجات تارجت" className="relative mx-auto mt-4 block w-full max-w-[680px] drop-shadow-[0_18px_30px_rgba(0,0,0,.35)] sm:-mt-1" />
        </div>
      </section>

      <div className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-2 px-5 py-3">
          {([["all", "الكل"], ["lamp", "لمبات"], ["panel", "بلفونيرات"], ["other", "أخرى"]] as const).map(([k, l]) => <Chip key={k} active={g === k} onClick={() => setG(k)}>{l}</Chip>)}
          <div className="relative ms-auto w-full sm:w-64"><Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" /><Input className="rounded-full ps-9" placeholder="ابحث: 9 وات، بلفونيرة..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1180px] grid-cols-2 gap-3 px-5 py-6 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {items.map(([id, p], k) => {
          const c = cart[id] || 0;
          return (
            <article key={id} style={{ animationDelay: `${Math.min(k, 12) * 30}ms` }} className="animate-rise flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition hover:-translate-y-1 hover:shadow-pop">
              <div className="relative bg-[#1E2160]"><img src={productImage(p)} alt={p.name} loading="lazy" className="mx-auto aspect-[4/5] w-full object-contain" />{watt(p) && <span className="absolute end-2.5 top-2.5 rounded-[8px] bg-accent px-2 py-0.5 font-display text-[13px] font-extrabold text-[#2a1600]">{watt(p)}W</span>}</div>
              <div className="flex flex-1 flex-col gap-2 p-3.5">
                <h3 className="font-display text-[14.5px] font-bold leading-snug">{p.name}</h3>
                <div className="flex items-baseline justify-between text-[12.5px] text-muted"><span>{p.perCarton} قطعة / كرتونة</span></div>
                <div className="num font-display text-[20px] font-extrabold text-brand dark:text-link">{p.wholesalePrice} <span className="text-[12px] font-semibold text-muted">ج.م / قطعة</span></div>
                <div className="text-[12.5px] text-muted">الكرتونة <b className="num text-ink">{money(p.wholesalePrice * p.perCarton)}</b></div>
                <div className="mt-auto flex items-center gap-1 rounded-control border border-line bg-surface-2 p-1">
                  <button aria-label="أقل" onClick={() => set(id, c - 1)} className="grid size-8 place-items-center rounded-[8px] hover:bg-line-2"><Minus size={15} /></button>
                  <input aria-label="عدد الكراتين" dir="ltr" inputMode="numeric" value={c || ""} placeholder="0" onChange={(e) => set(id, toNum(e.target.value))} className="num w-full min-w-0 bg-transparent text-center font-bold outline-none" />
                  <button aria-label="أكتر" onClick={() => set(id, c + 1)} className="grid size-8 place-items-center rounded-[8px] bg-brand text-white hover:brightness-110"><Plus size={15} /></button>
                </div>
              </div>
            </article>);
        })}
        {!items.length && <div className="col-span-full py-16 text-center text-muted">مفيش أصناف بالشكل ده. جرّب كلمة تانية.</div>}
      </div>

      {cartons > 0 && (
        <div className="animate-rise fixed inset-x-0 bottom-0 z-30 p-3">
          <div className="mx-auto flex max-w-[1180px] items-center gap-4 rounded-card bg-brand-deep px-5 py-3 text-white shadow-pop">
            <span className="grid size-10 place-items-center rounded-full bg-accent text-[#2a1600]"><ShoppingCart size={18} /></span>
            <div className="flex-1"><div className="text-[12.5px] text-white/70">{lines.length} صنف · {cartons} كرتونة</div><div className="num font-display text-[20px] font-extrabold">{money(total)}</div></div>
            <Button v="accent" onClick={() => setReview(true)}>راجع الطلب <ArrowRight size={16} className="rotate-180" /></Button>
          </div>
        </div>)}

      {review && (
        <Modal title="مراجعة الطلب" onClose={() => setReview(false)}
          footer={<>
            <Button onClick={() => { navigator.clipboard?.writeText(message); toast("اتنسخت الرسالة"); }}><Copy size={15} /> نسخ</Button>
            <a href={ready ? waLink(db.settings.company.phone.replace(/\D/g, "").length > 8 ? db.settings.company.phone : "01000000000", message) : undefined} target="_blank" rel="noreferrer" aria-disabled={!ready}>
              <Button v="primary" disabled={!ready}><MessageCircle size={16} /> ابعت على واتساب</Button></a>
          </>}>
          <div className="mb-4 space-y-2">{lines.map((l) => <div key={l.id} className="flex items-center justify-between gap-3 rounded-control bg-surface-2 px-3 py-2 text-[14px]"><span>{l.p.name} <Pill v="info">× {l.c}</Pill></span><b className="num">{money(l.c * l.p.perCarton * l.p.wholesalePrice)}</b></div>)}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="الاسم"><Input value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} /></Field>
            <Field label="الموبايل"><Input dir="ltr" inputMode="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) })} /></Field>
            <Field label="المنطقة" className="sm:col-span-2"><Input value={cust.area} onChange={(e) => setCust({ ...cust, area: e.target.value })} /></Field>
            <Field label="ملاحظات" className="sm:col-span-2"><Input value={cust.note} onChange={(e) => setCust({ ...cust, note: e.target.value })} /></Field>
          </div>
          <div className="mt-4 flex items-center justify-between rounded-control bg-info-bg px-4 py-3"><span className="text-[13px] text-muted">الإجمالي التقريبي</span><b className="num font-display text-[20px]">{money(total)}</b></div>
        </Modal>)}
      <a href="#/home" className="fixed start-3 top-3 z-40 hidden rounded-full bg-black/40 px-3 py-1 text-[12px] text-white backdrop-blur sm:block">← لوحة الإدارة</a>
    </div>
  );
}
