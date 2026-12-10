import type { Db } from '@/lib/supabase/data';

export type Role = 'owner' | 'accountant' | 'warehouse' | 'driver';

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  role: Role;
  van_id: string | null;
  active: boolean;
};

export type Auth = {
  /** The user's access token; every query is made with it so RLS applies. */
  jwt: string;
  profile: Profile;
  db: Db;
};

export type Van = {
  id: string;
  name: string;
  plate: string | null;
  driver_name: string | null;
  phone: string | null;
  active: boolean;
};

export type Product = {
  id: string;
  code: string;
  name: string;
  group: 'lamp' | 'panel' | 'other';
  per_carton: number;
  factory_price: number;
  wholesale_price: number;
  box_id: string | null;
  carton_id: string | null;
  opening_qty: number;
  min_stock: number;
  in_store: boolean;
  active: boolean;
  image_url: string | null;
  /** catalogue position: his invoice sequence, so lists follow the invoice order (0013) */
  sort_order?: number | null;
  /** false = the wholesale price is still a proposal (see 0005) */
  wholesale_price_confirmed?: boolean;
};

/** Where a supplier wants money: one row per method and number (0015). */
export type PaymentMethod = {
  id: string;
  party_id: string;
  method: 'instapay' | 'vodafone_cash' | 'bank' | 'other';
  number: string;
  holder: string | null;
  sort_order: number;
};

export type Packaging = {
  id: string;
  code: string;
  name: string;
  kind: 'box' | 'carton' | 'other';
  price: number;
  opening_qty: number;
  min_stock: number;
};

export type Party = {
  id: string;
  type: 'customer' | 'factory' | 'supplier';
  name: string;
  shop: string | null;
  activity: string | null;
  phone: string | null;
  phone2: string | null;
  area: string | null;
  address: string | null;
  landmark: string | null;
  map_url: string | null;
  credit_allowed: boolean;
  credit_limit: number;
  credit_days: number;
  opening_balance: number;
  note: string | null;
  active: boolean;
};

export type InvoiceRow = {
  id: string;
  type: 'sale' | 'factory' | 'pack';
  no: string;
  date: string;
  party_id: string;
  van_id: string | null;
  pay_type: 'cash' | 'credit';
  due_date: string | null;
  discount: number;
  status: 'new' | 'out' | 'delivered' | 'cancelled';
  driver: string | null;
  note: string | null;
  order_id: string | null;
  /** false = goods not yet accepted as received; the invoice moves no stock */
  received_confirmed?: boolean;
  /** when the receipt was confirmed, and by whom (0018) */
  received_confirmed_at?: string | null;
  received_confirmed_by?: string | null;
  created_at: string;
};

export type InvoiceLine = {
  id: string;
  invoice_id: string;
  product_id: string | null;
  packaging_id: string | null;
  name: string;
  cartons: number;
  qty: number;
  price: number;
  total: number;
  /** unit cost per piece frozen at save time; null on lines written before 0020 */
  cost: number | null;
};

export type Payment = {
  id: string;
  party_id: string;
  date: string;
  amount: number;
  method: string;
  van_id: string | null;
  invoice_id: string | null;
  note: string | null;
  /** cheque number or transfer reference (0017) */
  reference: string | null;
};

export type Expense = {
  id: string;
  date: string;
  category: string;
  amount: number;
  van_id: string | null;
  note: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  cancel_reason?: string | null;
};

/** one line of the change log of an expense: who changed what, and when */
export type ExpenseEdit = {
  id: string;
  expense_id: string;
  action: 'create' | 'update' | 'cancel' | 'restore';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  changed_by: string | null;
  changed_at: string;
};

export type StoreOrder = {
  id: string;
  name: string | null;
  phone: string | null;
  area: string | null;
  note: string | null;
  lines: { ref: string; cartons: number }[];
  status: 'new' | 'converted' | 'cancelled';
  invoice_id: string | null;
  created_at: string;
};

export type VanLog = {
  id: string;
  van_id: string;
  date: string;
  time: string;
  kind: string;
  party_id: string | null;
  place: string | null;
  note: string | null;
};

export type VanDay = {
  van_id: string;
  date: string;
  driver_name: string | null;
  odo_start: number | null;
  odo_end: number | null;
  cash_handed: number | null;
  note: string | null;
};

/** One row of v_product_cost: the two packaging halves and the honest unit cost. */
export type ProductCost = {
  product_id: string;
  pack_cost_piece: number | null;
  pack_cost_carton: number | null;
  pack_cost: number | null;
  unit_cost: number | null;
  cost_known: boolean;
  wholesale_price: number;
  /** profit per piece in pounds */
  profit_piece: number | null;
  /** markup on cost, whole percent: (sell - cost) / cost */
  profit_pct: number | null;
  /** selling price of a full carton = wholesale per piece x pieces per carton */
  carton_price: number | null;
};
