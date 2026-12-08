import { requireRole } from '@/lib/auth';
import { loadVans } from '@/lib/data';
import UsersView from '@/components/UsersView';
import type { Profile } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const auth = await requireRole(['owner']);
  const db = auth.db;
  const [vans, users] = await Promise.all([
    loadVans(db, false),
    db
      .from('profiles')
      .select('id,full_name,phone,role,van_id,active')
      .order('created_at')
      .then((r) => (r.data ?? []) as Profile[]),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>المستخدمين</h2>
          <p>مفيش تسجيل مفتوح: المالك بس هو اللي يضيف مستخدم أو يغيّر باسورد أو دور.</p>
        </div>
      </div>
      <UsersView users={users} vans={vans} meId={auth.profile.id} />
    </>
  );
}
