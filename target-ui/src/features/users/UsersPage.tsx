import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { Button, Card, Field, Input, Modal, PageHeader, Pill, Select, Table, Td, Th } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";
import { ROLE_LABEL } from "@/app/nav";
import type { User } from "@/lib/types";

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const blank: User = { name: "", phone: "", password: "", role: "driver", active: true };

// shortcut: passwords sit in the local demo DB in plain text; the real system uses Supabase Auth, created server-side with the service role.
export function UsersPage() {
  const { db, act } = useDB(); const toast = useToast();
  const [form, setForm] = useState<User | null>(null);
  const [reset, setReset] = useState<{ id: string; pw: string } | null>(null);
  const list = Object.entries(db.users);
  const upd = (id: string, f: Partial<User>) => act.put("users", id, { ...db.users[id], ...f });
  const dup = !!form && list.some(([, u]) => u.phone === form.phone);
  return (
    <>
      <PageHeader title="المستخدمين" sub="المالك بس هو اللي بيضيف ويوقف" actions={<Button v="primary" onClick={() => setForm(blank)}><Plus size={16} /> مستخدم جديد</Button>} />
      <Card flush>
        <Table><thead><tr><Th>الاسم</Th><Th>الموبايل</Th><Th>الدور</Th><Th>العربية</Th><Th>الحالة</Th><Th /></tr></thead><tbody>
          {list.map(([id, u]) => (
            <tr key={id}><Td className="font-semibold">{u.name}</Td><Td><span className="ltr">{u.phone}</span></Td>
              <Td><Select aria-label="الدور" className="w-36" value={u.role} disabled={u.role === "owner" && list.filter(([, x]) => x.role === "owner").length < 2} onChange={(e) => upd(id, { role: e.target.value as User["role"], vanId: e.target.value === "driver" ? u.vanId : undefined })}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Td>
              <Td>{u.role === "driver" ? <Select aria-label="العربية" className="w-40" value={u.vanId ?? ""} onChange={(e) => upd(id, { vanId: e.target.value || undefined })}><option value="">— من غير عربية —</option>{Object.entries(db.vans).map(([v, x]) => <option key={v} value={v}>{x.name}</option>)}</Select> : "—"}</Td>
              <Td><Pill v={u.active ? "ok" : "mute"}>{u.active ? "شغّال" : "موقوف"}</Pill></Td>
              <Td className="flex justify-end gap-2"><Button sm aria-label="تغيير كلمة السر" onClick={() => setReset({ id, pw: "" })}><KeyRound size={14} /></Button>
                <Button sm disabled={u.role === "owner"} onClick={() => upd(id, { active: !u.active })}>{u.active ? "إيقاف" : "تفعيل"}</Button></Td></tr>))}
        </tbody></Table>
      </Card>
      {form && (
        <Modal title="مستخدم جديد" onClose={() => setForm(null)} footer={<><Button onClick={() => setForm(null)}>رجوع</Button>
          <Button v="primary" disabled={!form.name || form.phone.length < 11 || form.password.length < 6 || dup || (form.role === "driver" && !form.vanId)} onClick={() => { act.put("users", null, form); toast("اتضاف المستخدم"); setForm(null); }}>حفظ</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="الاسم"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="الموبايل" hint={dup ? "الرقم ده مسجّل قبل كده" : undefined}><Input dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: digits(e.target.value) })} /></Field>
            <Field label="كلمة السر (٦ حروف على الأقل)"><Input dir="ltr" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            <Field label="الدور"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as User["role"] })}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            {form.role === "driver" && <Field label="العربية"><Select value={form.vanId ?? ""} onChange={(e) => setForm({ ...form, vanId: e.target.value })}><option value="">اختار</option>{Object.entries(db.vans).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</Select></Field>}
          </div>
        </Modal>)}
      {reset && (
        <Modal title="كلمة سر جديدة" onClose={() => setReset(null)} footer={<><Button onClick={() => setReset(null)}>رجوع</Button>
          <Button v="primary" disabled={reset.pw.length < 6} onClick={() => { upd(reset.id, { password: reset.pw }); toast("اتغيّرت كلمة السر"); setReset(null); }}>حفظ</Button></>}>
          <Field label={db.users[reset.id].name}><Input dir="ltr" value={reset.pw} onChange={(e) => setReset({ ...reset, pw: e.target.value })} /></Field>
        </Modal>)}
    </>
  );
}
