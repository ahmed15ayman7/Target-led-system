import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Card, Field, Input, Modal, PageHeader, Pill, Select, Table, Td, Th } from "@/components/ui";
import { useDB } from "@/state/store";
import { useToast } from "@/state/toast";

const ROLES = { owner: "المالك", accountant: "المحاسب", warehouse: "أمين المخزن", driver: "المندوب" } as const;
type Role = keyof typeof ROLES;
interface User { name: string; phone: string; role: Role; vanId?: string; active: boolean }

// shortcut: users live in page state, not the DB; real ones are Supabase Auth + profiles, created server-side with the service role.
export function UsersPage() {
  const { db } = useDB(); const toast = useToast();
  const [users, setUsers] = useState<User[]>([{ name: "المالك", phone: "01000000000", role: "owner", active: true }, { name: "مندوب تجريبي", phone: "01000000009", role: "driver", vanId: "van-1", active: true }]);
  const [form, setForm] = useState<User | null>(null);
  const upd = (i: number, f: Partial<User>) => setUsers((u) => u.map((x, k) => (k === i ? { ...x, ...f } : x)));
  return (
    <>
      <PageHeader title="المستخدمين" sub="المالك بس هو اللي بيضيف ويوقف" actions={<Button v="primary" onClick={() => setForm({ name: "", phone: "", role: "driver", active: true })}><Plus size={16} /> مستخدم جديد</Button>} />
      <Card flush>
        <Table><thead><tr><Th>الاسم</Th><Th>الموبايل</Th><Th>الدور</Th><Th>العربية</Th><Th>الحالة</Th><Th /></tr></thead><tbody>
          {users.map((u, i) => (
            <tr key={u.phone}><Td className="font-semibold">{u.name}</Td><Td><span className="ltr">{u.phone}</span></Td>
              <Td><Select className="w-36" value={u.role} onChange={(e) => upd(i, { role: e.target.value as Role })}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Td>
              <Td>{u.vanId ? db.vans[u.vanId]?.name : "—"}</Td>
              <Td><Pill v={u.active ? "ok" : "mute"}>{u.active ? "شغّال" : "موقوف"}</Pill></Td>
              <Td><Button sm disabled={u.role === "owner"} onClick={() => upd(i, { active: !u.active })}>{u.active ? "إيقاف" : "تفعيل"}</Button></Td></tr>))}
        </tbody></Table>
      </Card>
      {form && (
        <Modal title="مستخدم جديد" onClose={() => setForm(null)} footer={<><Button onClick={() => setForm(null)}>رجوع</Button>
          <Button v="primary" disabled={!form.name || form.phone.length < 11} onClick={() => { setUsers([...users, form]); toast("اتضاف المستخدم"); setForm(null); }}>حفظ</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="الاسم"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="الموبايل"><Input dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) })} /></Field>
            <Field label="الدور"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{Object.entries(ROLES).filter(([k]) => k !== "owner").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            {form.role === "driver" && <Field label="العربية"><Select value={form.vanId ?? ""} onChange={(e) => setForm({ ...form, vanId: e.target.value })}><option value="">اختار</option>{Object.entries(db.vans).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</Select></Field>}
          </div>
        </Modal>)}
    </>
  );
}
