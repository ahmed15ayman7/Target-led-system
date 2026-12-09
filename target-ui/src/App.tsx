import { AppShell } from "@/app/AppShell";
import { DBProvider } from "@/state/store";
import { SessionProvider, useSession } from "@/state/session";
import { LoginPage } from "@/app/LoginPage";
import { allowed } from "@/app/nav";
import { ToastProvider } from "@/state/toast";
import { DialogProvider } from "@/state/dialogs";
import { go, useRoute } from "@/lib/router";
import { HomePage } from "@/features/home/HomePage";
import { SalesPage } from "@/features/sales/SalesPage";
import { CustomersPage, CustomerProfile } from "@/features/customers/CustomersPage";
import { CreditPage } from "@/features/credit/CreditPage";
import { StockPage } from "@/features/stock/StockPage";
import { ProductsPage } from "@/features/products/ProductsPage";
import { ExpensesPage } from "@/features/expenses/ExpensesPage";
import { SuppliersPage } from "@/features/suppliers/SuppliersPage";
import { PurchaseDetail } from "@/features/suppliers/PurchaseDetail";
import { VansPage } from "@/features/vans/VansPage";
import { StorePage } from "@/features/store/StorePage";
import { DayPage } from "@/features/day/DayPage";
import { OrdersPage } from "@/features/orders/OrdersPage";
import { QuotePage } from "@/features/quote/QuotePage";
import { UsersPage } from "@/features/users/UsersPage";

function Router() {
  const { page, arg } = useRoute();
  const role = useSession()?.role;
  if (role && !allowed(page, role)) { go("home"); return null; }
  const view = {
    home: <HomePage />, sales: <SalesPage />, customers: <CustomersPage />, customer: <CustomerProfile id={arg} />, credit: <CreditPage />,
    stock: <StockPage />, products: <ProductsPage />, expenses: <ExpensesPage />, suppliers: <SuppliersPage />, purchase: <PurchaseDetail id={arg} />, vans: <VansPage />,
    day: <DayPage />, orders: <OrdersPage />, quote: <QuotePage />, users: <UsersPage />,
  }[page as string] ?? <HomePage />;
  return <AppShell page={page}>{view}</AppShell>;
}
/** the public store needs no login; everything else sits behind it */
function Gate() {
  const { page } = useRoute();
  if (page === "store") return <ToastProvider><StorePage /></ToastProvider>;
  return <SessionProvider fallback={(s) => <LoginPage {...s} />}><ToastProvider><DialogProvider><Router /></DialogProvider></ToastProvider></SessionProvider>;
}
export default function App() { return <DBProvider><Gate /></DBProvider>; }
