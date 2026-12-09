import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toNum } from "@/lib/format";

/* ---------- Button ---------- */
type BV = "primary" | "accent" | "ghost" | "danger" | "default";
const bv: Record<BV, string> = {
  default: "bg-surface text-ink border-line hover:bg-surface-2",
  primary: "bg-brand text-white border-brand hover:brightness-110",
  accent: "bg-accent text-[#2a1600] border-accent hover:brightness-105",
  ghost: "bg-transparent text-link border-transparent hover:bg-info-bg",
  danger: "bg-surface text-bad border-bad/40 hover:bg-bad-bg",
};
export function Button({ v = "default", sm, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: BV; sm?: boolean }) {
  return <button {...p} className={cn("inline-flex items-center justify-center gap-2 rounded-control border font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none", sm ? "px-3 py-1.5 text-[13px]" : "px-4 py-2.5 text-[14px]", bv[v], className)} />;
}

/* ---------- Card / Tile ---------- */
export function Card({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("rounded-card border border-line bg-surface shadow-card", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line-2 px-5 py-3.5">
          <h3 className="font-display text-[16px] font-bold">{title}</h3>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}
export function Tile({ label, value, sub, lead, tone }: { label: string; value: ReactNode; sub?: ReactNode; lead?: boolean; tone?: "good" | "bad" | "accent" }) {
  return (
    <div className={cn("animate-rise rounded-tile border p-4 shadow-card", lead ? "border-brand bg-brand text-white" : "border-line bg-surface")}>
      <div className={cn("text-[13px]", lead ? "text-white/75" : "text-muted")}>{label}</div>
      <div className={cn("num mt-1 font-display text-[24px] font-extrabold leading-tight", !lead && tone === "good" && "text-ok", !lead && tone === "bad" && "text-bad", !lead && tone === "accent" && "text-accent")}>{value}</div>
      {sub && <div className={cn("mt-0.5 text-[12.5px]", lead ? "text-white/70" : "text-muted")}>{sub}</div>}
    </div>
  );
}

/* ---------- Pill / Chip / Bar ---------- */
type PV = "ok" | "warn" | "bad" | "info" | "mute" | "acc";
const pv: Record<PV, string> = { ok: "bg-ok-bg text-ok", warn: "bg-warn-bg text-warn", bad: "bg-bad-bg text-bad", info: "bg-info-bg text-brand dark:text-link", mute: "bg-surface-2 text-muted border border-line", acc: "bg-accent-soft text-[#a65a0b] dark:text-accent" };
export const Pill = ({ v = "mute", children, className }: { v?: PV; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold", pv[v], className)}>{children}</span>
);
export const Chip = ({ active, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) => (
  <button {...p} className={cn("rounded-full border px-4 py-1.5 text-[13.5px] font-semibold transition", active ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink hover:bg-surface-2")} />
);
export function Bar({ pct, low }: { pct: number; low?: boolean }) {
  const c = low || pct > 100 ? "bg-bad" : pct > 80 ? "bg-accent" : "bg-brand";
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-line-2"><div className={cn("h-full rounded-full transition-all", c)} style={{ width: `${Math.min(100, pct)}%` }} /></div>;
}

/* ---------- Inputs ---------- */
const inp = "w-full rounded-control border border-line bg-surface px-3 py-2 text-[14px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(inp, className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cn(inp, "pe-8", className)} />;
/** numeric input accepting Arabic-Indic digits */
export function NumInput({ value, onChange, className, ...p }: { value?: number; onChange: (n: number) => void; className?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value == null ? "" : String(value));
  // keep what the user typed ("21.") while editing; resync only when the value changes from outside
  useEffect(() => { if (value != null && toNum(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line
  return <input {...p} inputMode="decimal" dir="ltr" value={text} onChange={(e) => { setText(e.target.value); onChange(toNum(e.target.value)); }} className={cn(inp, "num text-end", className)} />;
}
export const Field = ({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: ReactNode }) => (
  <label className={cn("block", className)}><span className="mb-1 block text-[12.5px] font-semibold text-muted">{label}</span>{children}{hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}</label>
);

/* ---------- Modal ---------- */
export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", f); document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", f); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-brand-deep/55 p-0 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal className={cn("animate-pop flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-card bg-surface shadow-pop sm:rounded-card", wide ? "sm:max-w-[1000px]" : "sm:max-w-[580px]")}>
        <header className="flex items-center justify-between border-b border-line-2 px-5 py-3.5">
          <h2 className="font-display text-[18px] font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="إغلاق" className="rounded-control p-1.5 text-muted hover:bg-surface-2"><X size={18} /></button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------- Table ---------- */
/** On a phone each row becomes a card: header texts are copied onto the cells as data-label (see index.css). */
export function Table({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const t = ref.current; if (!t) return;
    const heads = [...(t.tHead?.rows[0]?.cells ?? [])].map((h) => h.textContent || "");
    t.querySelectorAll("tbody tr").forEach((r) => [...(r as HTMLTableRowElement).cells].forEach((c, i) => { if (heads[i]) c.dataset.label = heads[i]; }));
  });
  return <div className="scroll-x"><table ref={ref} className="num stack w-full border-collapse text-[14px]">{children}</table></div>;
}
export const Th = ({ children, n, className }: { children?: ReactNode; n?: boolean; className?: string }) => <th className={cn("whitespace-nowrap bg-surface-2 px-4 py-2.5 text-[12.5px] font-semibold text-muted", n ? "text-end" : "text-start", className)}>{children}</th>;
export const Td = ({ children, n, className, colSpan }: { children?: ReactNode; n?: boolean; className?: string; colSpan?: number }) => <td colSpan={colSpan} className={cn("border-t border-line-2 px-4 py-3 align-middle", n && "text-end", className)}>{children}</td>;

export function Empty({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-info-bg text-brand dark:text-link">{icon}</div>
      <div className="font-display text-[16px] font-bold">{title}</div>
      {hint && <p className="max-w-sm text-[13.5px] text-muted">{hint}</p>}
      {action}
    </div>
  );
}
export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-display text-[28px] font-extrabold leading-tight">{title}</h1>{sub && <p className="mt-1 text-[14px] text-muted">{sub}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
/** two-press delete: "متأكد؟ دوس تاني" */
export function ConfirmButton({ label, onConfirm, ...p }: { label: string; onConfirm: () => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <Button v="danger" {...p} onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? "متأكد؟ دوس تاني" : label}</Button>;
}
