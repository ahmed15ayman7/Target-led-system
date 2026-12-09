import { Home, CalendarDays, Receipt, FileText, Truck, ShoppingCart, Users, CreditCard, Wallet, Package, Factory, Tag, UserCog, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/types";

export interface NavItem { id: string; label: string; icon: LucideIcon; roles?: Role[] }
const ALL: Role[] = ["owner", "accountant", "warehouse", "driver"];
const OFFICE: Role[] = ["owner", "accountant"], STORE: Role[] = ["owner", "accountant", "warehouse"], NOT_WH: Role[] = ["owner", "accountant", "driver"], NOT_DRIVER: Role[] = STORE;

/** docs/03 matrix: what each role sees. Hiding is convenience; on the live system RLS is the boundary. */
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "اليوم", items: [{ id: "home", label: "الرئيسية", icon: Home }, { id: "day", label: "اليومية", icon: CalendarDays }] },
  { group: "البيع والتوزيع", items: [
    { id: "sales", label: "فواتير البيع", icon: Receipt }, { id: "quote", label: "بيان أسعار", icon: FileText, roles: NOT_WH },
    { id: "vans", label: "العربية والتحركات", icon: Truck }, { id: "orders", label: "طلبات المتجر", icon: ShoppingCart }] },
  { group: "العملاء والفلوس", items: [
    { id: "customers", label: "العملاء", icon: Users }, { id: "credit", label: "البيع الآجل", icon: CreditCard, roles: OFFICE }, { id: "expenses", label: "المصاريف", icon: Wallet, roles: NOT_WH }] },
  { group: "المخزن والمشتريات", items: [
    { id: "stock", label: "المخزن", icon: Package, roles: NOT_DRIVER }, { id: "suppliers", label: "المشتريات والموردين", icon: Factory, roles: STORE }, { id: "products", label: "الأصناف والأسعار", icon: Tag, roles: NOT_DRIVER }] },
  { group: "الإدارة", items: [{ id: "users", label: "المستخدمين", icon: UserCog, roles: ["owner"] }] },
];
export const ROLE_LABEL: Record<Role, string> = { owner: "المالك", accountant: "المحاسب", warehouse: "أمين المخزن", driver: "المندوب" };
export const allowed = (page: string, role: Role) => {
  const item = NAV.flatMap((g) => g.items).find((i) => i.id === page);
  return !item || (item.roles ?? ALL).includes(role);
};
export const navFor = (role: Role) => NAV.map((g) => ({ ...g, items: g.items.filter((i) => (i.roles ?? ALL).includes(role)) })).filter((g) => g.items.length);
