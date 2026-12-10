'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import {
  Banknote, CalendarDays, CreditCard, Factory, FileText, Home, Package, Receipt, ShoppingCart,
  Tag, Truck, Users, Wallet, UserCog, LineChart, FileBarChart, type LucideIcon,
} from 'lucide-react';

export type IconKey =
  | 'home' | 'day' | 'sales' | 'quote' | 'vans' | 'orders' | 'customers'
  | 'credit' | 'expenses' | 'stock' | 'suppliers' | 'products' | 'users' | 'cash' | 'charts' | 'report';

const ICONS: Record<IconKey, LucideIcon> = {
  home: Home,
  day: CalendarDays,
  sales: Receipt,
  quote: FileText,
  vans: Truck,
  orders: ShoppingCart,
  customers: Users,
  credit: CreditCard,
  expenses: Wallet,
  stock: Package,
  suppliers: Factory,
  products: Tag,
  users: UserCog,
  cash: Banknote,
  charts: LineChart,
  report: FileBarChart,
};

export type NavItem = { href: string; label: string; icon: IconKey; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

export default function Nav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement | null>(null);

  // On a phone the nav is one row that scrolls sideways. The active item can sit
  // half outside the row, which reads as clipped text against the edge, so bring it
  // into view horizontally. Vertical scrolling is left alone.
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('a.on');
    if (!nav || !active) return;
    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < navBox.left || box.right > navBox.right) {
      nav.scrollLeft += box.left - navBox.left - (navBox.width - box.width) / 2;
    }
  }, [pathname]);

  return (
    <nav className="nav" ref={ref}>
      {groups.map((group) => (
        <div key={group.title} style={{ display: 'contents' }}>
          <div className="grp">{group.title}</div>
          {group.items.map((item) => {
            const Icon = ICONS[item.icon];
            const on = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link key={item.href} href={item.href} className={on ? 'on' : undefined}>
                <Icon />
                <span>{item.label}</span>
                {item.badge ? <span className="count">{item.badge}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
