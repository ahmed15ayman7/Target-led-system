import type { Order } from "./types.ts";

const D = "٠١٢٣٤٥٦٧٨٩";
const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(D.indexOf(d)));

/** Parses the WhatsApp message format from docs/02-business-rules.md §12. Returns null if no code or no lines. */
export function parseOrder(text: string): Order | null {
  const t = latin(text);
  const field = (k: string) => (t.match(new RegExp(`${k}:[ \\t]*(.*)`)) || [])[1]?.trim() ?? "";
  const code = field("كود الطلب");
  const lines = [...t.matchAll(/\[([A-Za-z0-9_-]+)\][^\n]*?×\s*(\d+)/g)].map((m) => ({ ref: m[1], cartons: +m[2] }));
  if (!code || !lines.length) return null;
  return { code, name: field("الاسم"), phone: field("الموبايل"), area: field("المنطقة"), note: field("ملاحظات"), lines, status: "new" };
}
