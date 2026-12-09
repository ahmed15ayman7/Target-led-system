import { Home, CalendarDays, Receipt, FileText, Truck, ShoppingCart, Users, CreditCard, Wallet, Package, Factory, Tag, UserCog, type LucideIcon } from "lucide-react";
export interface NavItem { id: string; label: string; icon: LucideIcon; ready: boolean }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "اليوم", items: [{ id: "home", label: "الرئيسية", icon: Home, ready: true }, { id: "day", label: "اليومية", icon: CalendarDays, ready: false }] },
  { group: "البيع والتوزيع", items: [
    { id: "sales", label: "فواتير البيع", icon: Receipt, ready: true }, { id: "quote", label: "بيان أسعار", icon: FileText, ready: false },
    { id: "vans", label: "العربية والتحركات", icon: Truck, ready: true }, { id: "orders", label: "طلبات المتجر", icon: ShoppingCart, ready: false }] },
  { group: "العملاء والفلوس", items: [
    { id: "customers", label: "العملاء", icon: Users, ready: true }, { id: "credit", label: "البيع الآجل", icon: CreditCard, ready: true }, { id: "expenses", label: "المصاريف", icon: Wallet, ready: true }] },
  { group: "المخزن والمشتريات", items: [
    { id: "stock", label: "المخزن", icon: Package, ready: true }, { id: "suppliers", label: "المصنع والموردين", icon: Factory, ready: true }, { id: "products", label: "الأصناف والأسعار", icon: Tag, ready: true }] },
  { group: "جديد", items: [{ id: "users", label: "المستخدمين", icon: UserCog, ready: false }] },
];
