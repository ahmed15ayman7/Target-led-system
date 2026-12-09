import { useEffect, useState, type ReactNode } from "react";
import { Moon, Sun, Store, RotateCcw } from "lucide-react";
import { Facets } from "@/components/Facets";
import { logoWhite } from "@/assets/images";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";

export function AppShell({ page, children }: { page: string; children: ReactNode }) {
  const [armed, setArmed] = useState(false);
  const { act } = useDB(); const toast = useToast();
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
  const link = (it: (typeof NAV)[number]["items"][number], mobile?: boolean) => {
    const on = page === it.id || (it.id === "customers" && page === "customer");
    return (
      <a key={it.id} href={`#/${it.id}`} className={cn("relative flex shrink-0 items-center gap-3 rounded-control text-[14.5px] font-semibold transition",
        mobile ? "whitespace-nowrap px-3 py-2" : "px-3.5 py-2.5", on ? "bg-white/12 text-white" : "text-white/70 hover:bg-white/8 hover:text-white")}>
        {on && !mobile && <span className="absolute inset-y-2 end-0 w-1 rounded-s bg-accent" />}
        <it.icon size={18} strokeWidth={1.8} className={on ? "text-accent" : ""} />
        {it.label}
      </a>
    );
  };
  return (
    <div className="min-h-screen lg:flex">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[250px] shrink-0 flex-col bg-brand-deep lg:flex">
        <div className="relative h-[118px] overflow-hidden">
          <Facets />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-transparent to-brand-deep/40">
            <img src={logoWhite} alt="Target" className="h-11" />
            <span className="text-[12px] text-white/80">إدارة البيع والتوزيع</span>
          </div>
        </div>
        <nav className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1 px-3.5 text-[11.5px] font-semibold tracking-wide text-white/45">{g.group}</div>
              <div className="space-y-0.5">{g.items.map((i) => link(i))}</div>
            </div>
          ))}
        </nav>
        <div className="space-y-2 border-t border-white/10 p-3">
          <a href="#/store" className="flex items-center gap-2 rounded-control bg-accent px-3 py-2 text-[13.5px] font-bold text-[#2a1600]"><Store size={16} /> افتح المتجر العام</a>
          <div className="flex items-center justify-between px-1 text-white/70">
            <div className="flex items-center gap-2 text-[13px]"><span className="grid size-7 place-items-center rounded-full bg-white/15 font-display text-[12px] font-bold text-white">م</span> المالك</div>
            <div className="flex gap-1">
              <button onClick={() => setDark(!dark)} aria-label="الثيم" className="rounded p-1.5 hover:bg-white/10">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
              <button aria-label="رجّع بيانات التجربة" title="رجّع بيانات التجربة" onClick={() => { if (!armed) return setArmed(true); act.reset(); setArmed(false); toast("رجعت البيانات التجريبية"); }} className={cn("flex items-center gap-1 rounded p-1.5 text-[12px] hover:bg-white/10", armed && "bg-bad/80 text-white")}><RotateCcw size={16} />{armed && "متأكد؟ دوس تاني"}</button>
            </div>
          </div>
        </div>
      </aside>
      {/* mobile top bar */}
      <header className="sticky top-0 z-30 bg-brand-deep lg:hidden">
        <div className="relative flex h-14 items-center justify-between overflow-hidden px-4">
          <Facets /><img src={logoWhite} alt="Target" className="relative h-8" />
          <div className="relative flex gap-1 text-white"><button onClick={() => setDark(!dark)} className="rounded p-2">{dark ? <Sun size={18} /> : <Moon size={18} />}</button><a href="#/store" className="rounded p-2"><Store size={18} /></a></div>
        </div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto px-2 pb-2">{NAV.flatMap((g) => g.items).map((i) => link(i, true))}</nav>
      </header>
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-9 lg:py-8"><div className="mx-auto max-w-[1280px]" key={page}>{children}</div></main>
    </div>
  );
}
