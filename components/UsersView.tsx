'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { adminCreateUser, adminSetPassword, adminUpdateProfile } from '@/app/actions';
import { toE164 } from '@/lib/format';
import type { Profile, Role, Van } from '@/lib/types';

const ROLE_LABEL: Record<Role, string> = {
  owner: 'مالك',
  accountant: 'محاسب',
  warehouse: 'أمين مخزن',
  driver: 'مندوب',
};

const ROLES: Role[] = ['owner', 'accountant', 'warehouse', 'driver'];

export default function UsersView({ users, vans, meId }: { users: Profile[]; vans: Van[]; meId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [openPw, setOpenPw] = useState<string | null>(null);
  const [pw, setPw] = useState('');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, message: string) => {
    setError(null);
    setToast(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? 'حصلت مشكلة.');
      else {
        setToast(message);
        setOpenPw(null);
        setPw('');
        router.refresh();
      }
    });
  };

  async function addUser(formData: FormData) {
    const phone = String(formData.get('phone') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    const full_name = String(formData.get('full_name') ?? '').trim();
    const role = String(formData.get('role') ?? 'driver') as Role;
    const van_id = (String(formData.get('van_id') ?? '') || null) as string | null;
    if (!phone || !full_name) {
      setError('الموبايل والاسم مطلوبين.');
      return;
    }
    if (password.length < 6) {
      setError('الباسورد 6 حروف على الأقل.');
      return;
    }
    run(() => adminCreateUser({ phone: toE164(phone), password, full_name, role, van_id }), 'المستخدم اتضاف.');
  }

  return (
    <>
      {error ? <div className="alert bad">{error}</div> : null}
      {toast ? <div className="alert ok">{toast}</div> : null}

      <div className="grid g2">
        <section className="card">
          <header>
            <h3>مستخدم جديد</h3>
          </header>
          <form action={addUser} className="pad form-row">
            <div className="field">
              <label>الاسم</label>
              <input name="full_name" required />
            </div>
            <div className="field">
              <label>الموبايل</label>
              <input name="phone" inputMode="tel" placeholder="01xxxxxxxxx" required />
            </div>
            <div className="field">
              <label>الدور</label>
              <select name="role" defaultValue="driver">
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>العربية (للمندوب)</label>
              <select name="van_id" defaultValue="">
                <option value="">بدون</option>
                {vans.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            <div className="field span">
              <label>باسورد مبدئي</label>
              <input name="password" type="text" minLength={6} required placeholder="6 حروف على الأقل" />
            </div>
            <div className="span">
              <button className="btn primary" type="submit" disabled={pending}>
                {pending ? '...' : 'إضافة المستخدم'}
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <header>
            <h3>المستخدمين</h3>
          </header>
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>الموبايل</th>
                  <th>الدور</th>
                  <th>العربية</th>
                  <th>الحالة</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="الاسم">
                      {u.full_name}
                      {u.id === meId ? <div className="sub">(إنت)</div> : null}
                    </td>
                    <td data-label="الموبايل" className="ltr">{u.phone}</td>
                    <td data-label="الدور">
                      <select
                        defaultValue={u.role}
                        disabled={pending || u.id === meId}
                        onChange={(e) =>
                          run(
                            () =>
                              adminUpdateProfile({
                                id: u.id,
                                full_name: u.full_name,
                                role: e.target.value as Role,
                                van_id: u.van_id,
                                active: u.active,
                              }),
                            'الدور اتغيّر.',
                          )
                        }
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                        ))}
                      </select>
                    </td>
                    <td data-label="العربية">
                      <select
                        defaultValue={u.van_id ?? ''}
                        disabled={pending}
                        onChange={(e) =>
                          run(
                            () =>
                              adminUpdateProfile({
                                id: u.id,
                                full_name: u.full_name,
                                role: u.role,
                                van_id: (e.target.value || null) as string | null,
                                active: u.active,
                              }),
                            'العربية اتغيّرت.',
                          )
                        }
                      >
                        <option value="">بدون</option>
                        {vans.map((v) => (
                          <option key={v.id} value={v.id}>{v.name}</option>
                        ))}
                      </select>
                    </td>
                    <td data-label="الحالة">
                      {u.active ? (
                        <button
                          className="btn sm"
                          disabled={pending || u.id === meId}
                          onClick={() =>
                            run(
                              () =>
                                adminUpdateProfile({
                                  id: u.id,
                                  full_name: u.full_name,
                                  role: u.role,
                                  van_id: u.van_id,
                                  active: false,
                                }),
                              'المستخدم اتوقف.',
                            )
                          }
                        >
                          إيقاف
                        </button>
                      ) : (
                        <button
                          className="btn sm"
                          disabled={pending}
                          onClick={() =>
                            run(
                              () =>
                                adminUpdateProfile({
                                  id: u.id,
                                  full_name: u.full_name,
                                  role: u.role,
                                  van_id: u.van_id,
                                  active: true,
                                }),
                              'المستخدم رجع يشتغل.',
                            )
                          }
                        >
                          تفعيل
                        </button>
                      )}
                    </td>
                    <td>
                      {openPw === u.id ? (
                        <span className="inline">
                          <input
                            value={pw}
                            onChange={(e) => setPw(e.target.value)}
                            placeholder="باسورد جديد"
                            style={{ width: 140 }}
                          />
                          <button
                            className="btn sm primary"
                            disabled={pending || pw.length < 6}
                            onClick={() => run(() => adminSetPassword({ id: u.id, phone: u.phone, password: pw }), 'الباسورد اتغيّر.')}
                          >
                            حفظ
                          </button>
                          <button className="btn sm" onClick={() => { setOpenPw(null); setPw(''); }}>
                            إلغاء
                          </button>
                        </span>
                      ) : (
                        <button className="btn sm" disabled={pending} onClick={() => { setOpenPw(u.id); setPw(''); }}>
                          تغيير الباسورد
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
