import { useState } from "react";
import { LogIn } from "lucide-react";
import { Facets } from "@/components/Facets";
import { Button, Field, Input } from "@/components/ui";
import { logoWhite } from "@/assets/images";
import { useDB } from "@/state/store";
import { ROLE_LABEL } from "./nav";

/** Mobile + password only; no sign-up (docs/03). The quick-enter chips exist because this is a demo. */
export function LoginPage({ login, loginAs }: { login: (p: string, pw: string) => string | null; loginAs: (id: string) => void }) {
  const { db } = useDB();
  const [phone, setPhone] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState<string | null>(null);
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden p-5">
      <Facets seed={4417} />
      <form onSubmit={(e) => { e.preventDefault(); setErr(login(phone, pw)); }} className="animate-pop relative w-full max-w-[400px] rounded-card bg-surface p-7 shadow-pop">
        <div className="-mx-7 -mt-7 mb-6 grid h-24 place-items-center rounded-t-card bg-brand-deep"><img src={logoWhite} alt="Target" className="h-12" /></div>
        <h1 className="font-display text-[24px] font-extrabold">دخول السيستم</h1>
        <p className="mb-5 mt-1 text-[13.5px] text-muted">موبايل وباسورد. مفيش تسجيل من هنا، المستخدمين بيتضافوا من صفحة المستخدمين.</p>
        <div className="space-y-4">
          <Field label="الموبايل"><Input dir="ltr" inputMode="tel" autoComplete="username" placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="الباسورد"><Input dir="ltr" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {err && <div role="alert" className="rounded-control bg-bad-bg px-3 py-2 text-[13px] font-medium text-bad">{err}</div>}
          <Button v="primary" type="submit" className="w-full"><LogIn size={16} /> دخول</Button>
        </div>
        <div className="mt-6 border-t border-line-2 pt-4">
          <div className="mb-2 text-[12px] font-semibold text-muted">نسخة تجريبية: ادخل بدور</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(db.users).filter(([, u]) => u.active).map(([id, u]) => <button type="button" key={id} onClick={() => loginAs(id)} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-[12.5px] font-semibold hover:border-brand">{ROLE_LABEL[u.role]}</button>)}
          </div>
        </div>
      </form>
    </div>
  );
}
