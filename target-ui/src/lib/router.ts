import { useEffect, useState } from "react";
/** Tiny hash router: #/sales or #/customers/c-demo1 */
export function useRoute() {
  const get = () => (location.hash.replace(/^#\/?/, "") || "home").split("/");
  const [r, setR] = useState(get);
  useEffect(() => { const f = () => setR(get()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return { page: r[0], arg: r[1] };
}
export const go = (to: string) => { location.hash = "/" + to; };
