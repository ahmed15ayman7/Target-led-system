import { AppShell } from "@/app/AppShell";
import { DBProvider } from "@/state/store";
import { ToastProvider } from "@/state/toast";
import { DialogProvider } from "@/state/dialogs";
import { useRoute } from "@/lib/router";
import { NAV } from "@/app/nav";
import { HomePage } from "@/features/home/HomePage";
import { SalesPage } from "@/features/sales/SalesPage";
import { CustomersPage, CustomerProfile } from "@/features/customers/CustomersPage";
import { CreditPage } from "@/features/credit/CreditPage";
import { StockPage } from "@/features/stock/StockPage";
import { ProductsPage } from "@/features/products/ProductsPage";
import { ExpensesPage } from "@/features/expenses/ExpensesPage";
import { SuppliersPage } from "@/features/suppliers/SuppliersPage";
import { VansPage } from "@/features/vans/VansPage";
import { StorePage } from "@/features/store/StorePage";
import { ComingSoon } from "@/features/ComingSoon";

function Router() {
  const { page, arg } = useRoute();
  if (page === "store") return <StorePage />;
  const title = NAV.flatMap((g) => g.items).find((i) => i.id === page)?.label ?? "";
  const view = {
    home: <HomePage />, sales: <SalesPage />, customers: <CustomersPage />, customer: <CustomerProfile id={arg} />, credit: <CreditPage />,
    stock: <StockPage />, products: <ProductsPage />, expenses: <ExpensesPage />, suppliers: <SuppliersPage />, vans: <VansPage />,
  }[page as string] ?? <ComingSoon title={title || "الشاشة"} />;
  return <AppShell page={page}>{view}</AppShell>;
}
export default function App() {
  return <DBProvider><ToastProvider><DialogProvider><Router /></DialogProvider></ToastProvider></DBProvider>;
}
