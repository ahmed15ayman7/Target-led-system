import { Home, CalendarDays, Receipt, FileText, Truck, ShoppingCart, Users, CreditCard, Wallet, Package, Factory, Tag, UserCog, type LucideIcon } from "lucide-react";
export interface NavItem { id: string; label: string; icon: LucideIcon }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "اليوم", items: [{ id: "home", label: "الرئيسية", icon: Home }, { id: "day", label: "اليومية", icon: CalendarDays }] },
  { group: "البيع والتوزيع", items: [
    { id: "sales", label: "فواتير البيع", icon: Receipt }, { id: "quote", label: "بيان أسعار", icon: FileText },
    { id: "vans", label: "العربية والتحركات", icon: Truck }, { id: "orders", label: "طلبات المتجر", icon: ShoppingCart }] },
  { group: "العملاء والفلوس", items: [
    { id: "customers", label: "العملاء", icon: Users }, { id: "credit", label: "البيع الآجل", icon: CreditCard }, { id: "expenses", label: "المصاريف", icon: Wallet }] },
  { group: "المخزن والمشتريات", items: [
    { id: "stock", label: "المخزن", icon: Package }, { id: "suppliers", label: "المصنع والموردين", icon: Factory }, { id: "products", label: "الأصناف والأسعار", icon: Tag }] },
  { group: "جديد", items: [{ id: "users", label: "المستخدمين", icon: UserCog }] },
];
