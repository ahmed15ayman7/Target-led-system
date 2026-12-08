'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarDays, CreditCard, Factory, FileText, Home, Package, Receipt, ShoppingCart,
  Tag, Truck, Users, Wallet, UserCog, type LucideIcon,
} from 'lucide-react';

export type IconKey =
  | 'home' | 'day' | 'sales' | 'quote' | 'vans' | 'orders' | 'customers'
  | 'credit' | 'expenses' | 'stock' | 'suppliers' | 'products' | 'users';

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
};

export type NavItem = { href: string; label: string; icon: IconKey; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

export default function Nav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav className="nav">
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
