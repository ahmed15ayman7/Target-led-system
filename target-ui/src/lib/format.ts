const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** Accept Arabic-Indic digits in numeric inputs. */
export const toNum = (v: string | number): number => {
  if (typeof v === "number") return v;
  const s = v.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[٫,]/g, ".").replace(/[^\d.-]/g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const fmt0 = (n: number) => nf0.format(n || 0);
export const fmt = (n: number) => nf2.format(r2(n || 0));
export const money = (n: number) => `${fmt(n)} ج.م`;

export const TODAY = "2026-12-09";
export const dmy = (iso?: string) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${+d}/${+m}/${y}`;
};
const DAYS = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
export const dayName = (iso: string) => DAYS[new Date(iso + "T12:00:00").getDay()];
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((+new Date(b + "T12:00:00") - +new Date(a + "T12:00:00")) / 864e5);

/** DB: +201xxxxxxxxx — UI: 01xxxxxxxxx */
export const phoneUi = (p: string) => (p?.startsWith("+20") ? "0" + p.slice(3) : p || "");
export const waLink = (p: string, text?: string) =>
  `https://wa.me/20${phoneUi(p).replace(/^0/, "")}${text ? "?text=" + encodeURIComponent(text) : ""}`;
