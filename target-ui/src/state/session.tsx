import { createContext, useContext, useState, type ReactNode } from "react";
import { useDB } from "./store";
import type { Role, User } from "@/lib/types";

interface Session { id: string; user: User; role: Role; login(phone: string, password: string): string | null; loginAs(id: string): void; logout(): void }
const C = createContext<Session | null>(null);
export const useSession = () => useContext(C);
const KEY = "tg-session";

/** Mock of the live login (docs/03): mobile + password, accounts created by the owner, a stopped user cannot enter. */
export function SessionProvider({ children, fallback }: { children: ReactNode; fallback: (s: Pick<Session, "login" | "loginAs">) => ReactNode }) {
  const { db } = useDB();
  const [id, setId] = useState<string | null>(() => { try { return localStorage.getItem(KEY); } catch { return null; } });
  const put = (v: string | null) => { setId(v); try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* ignore */ } };
  const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
  const login = (phone: string, password: string) => {
    const hit = Object.entries(db.users).find(([, u]) => digits(u.phone) === digits(phone));
    if (!hit || hit[1].password !== password) return "الموبايل أو الباسورد غلط.";
    if (!hit[1].active) return "الحساب ده موقوف. كلّم المالك.";
    put(hit[0]); return null;
  };
  const user = id ? db.users[id] : undefined;
  const api = { login, loginAs: (k: string) => put(k), logout: () => put(null) };
  if (!id || !user || !user.active) return <>{fallback(api)}</>;
  return <C.Provider value={{ id, user, role: user.role, ...api }}>{children}</C.Provider>;
}
