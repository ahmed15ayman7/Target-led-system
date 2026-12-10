import { Store } from 'lucide-react';
import Facets from '@/components/Facets';
import ThemeToggle from '@/components/ThemeToggle';
import Nav, { type NavGroup } from '@/components/Nav';
import { requireAuth } from '@/lib/auth';
import { logoutAction } from '@/app/login/actions';
import type { Role } from '@/lib/types';

const ROLE_LABEL: Record<Role, string> = {
  owner: 'المالك',
  accountant: 'المحاسب',
  warehouse: 'أمين المخزن',
  driver: 'المندوب',
};

/** docs/03-roles-and-auth.md — which sections each role sees. Hiding is
 *  convenience only: RLS is what actually stops anyone. */
function navFor(role: Role): NavGroup[] {
  const office = role === 'owner' || role === 'accountant';
  const store = role === 'owner' || role === 'accountant' || role === 'warehouse';
  return [
    {
      title: 'اليوم',
      items: [
        { href: '/home', label: 'الرئيسية', icon: 'home' },
        { href: '/day', label: 'اليومية', icon: 'day' },
        ...(office ? [{ href: '/charts', label: 'الشارتس', icon: 'charts' as const }] : []),
        ...(office ? [{ href: '/reports/week', label: 'تقرير الأسبوع', icon: 'report' as const }] : []),
      ],
    },
    {
      title: 'البيع والتوزيع',
      items: [
        { href: '/sales', label: 'فواتير البيع', icon: 'sales' },
        ...(role !== 'warehouse' ? [{ href: '/quote', label: 'بيان أسعار', icon: 'quote' as const }] : []),
        { href: '/vans', label: 'العربية والتحركات', icon: 'vans' },
        { href: '/orders', label: 'طلبات المتجر', icon: 'orders' },
      ],
    },
    {
      title: 'العملاء والفلوس',
      items: [
        { href: '/customers', label: 'العملاء', icon: 'customers' },
        ...(office ? [{ href: '/credit', label: 'البيع الآجل', icon: 'credit' as const }] : []),
        ...(office ? [{ href: '/cash', label: 'الخزنة', icon: 'cash' as const }] : []),
        ...(role !== 'warehouse' ? [{ href: '/expenses', label: 'المصاريف', icon: 'expenses' as const }] : []),
      ],
    },
    {
      title: 'المخزن والمشتريات',
      items: [
        // A driver's stock lives on his van screen (/vans); the warehouse and the
        // cost-bearing price list are not his (docs/03 matrix).
        ...(role !== 'driver' ? [{ href: '/stock', label: 'المخزن', icon: 'stock' as const }] : []),
        ...(store ? [{ href: '/suppliers', label: 'المشتريات والموردين', icon: 'suppliers' as const }] : []),
        ...(role !== 'driver' ? [{ href: '/products', label: 'الأصناف والأسعار', icon: 'products' as const }] : []),
      ],
    },
    ...(role === 'owner'
      ? [{ title: 'الإدارة', items: [{ href: '/users', label: 'المستخدمين', icon: 'users' as const }] }]
      : []),
  ];
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuth();
  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <Facets />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/logo-white.png" alt="تارجت" />
          <small>سيستم البيع والتوزيع</small>
        </div>
        <Nav groups={navFor(auth.profile.role)} />
        <a className="store-cta" href="/store.html" target="_blank" rel="noreferrer"><Store /> افتح المتجر العام</a>
        <div className="me">
          <div className="who">
            <span className="av">{auth.profile.full_name.trim()[0]}</span>
            <div><b>{auth.profile.full_name}</b><br /><small>{ROLE_LABEL[auth.profile.role]}</small></div>
          </div>
          <ThemeToggle />
          <form action={logoutAction}>
            <button className="btn sm ghost" type="submit" style={{ color: 'rgba(255,255,255,.8)' }}>
              خروج
            </button>
          </form>
        </div>
      </aside>
      <main className="main">
        <div className="main-in">{children}</div>
      </main>
    </div>
  );
}
