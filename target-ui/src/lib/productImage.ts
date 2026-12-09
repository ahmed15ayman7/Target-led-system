import { productImages as I } from "@/assets/images";
import type { Product } from "./types";
export function productImage(p: Product) {
  const n = p.name;
  if (n.includes("10+10")) return I.p1010;
  if (n.includes("زجاجي")) return I.slim;
  if (n.includes("بلفونيرة")) return n.includes("40") ? I.p40 : n.includes("30") ? I.p30 : I.p20;
  if (n.includes("كاسة") || n.includes(" 7 ")) return I.s7;
  for (const w of ["50", "35", "20", "12", "9"]) if (n.includes(` ${w} `)) return I["b" + w];
  return I.slim;
}
export const watt = (p: Product) => (p.name.match(/(\d+(?:\+\d+)?)\s*وات/) || [])[1] ?? "";
