export type Group = "lamp" | "panel" | "other";
export type PartyType = "customer" | "factory" | "supplier";
export type InvoiceType = "sale" | "factory" | "pack";
export type InvoiceStatus = "new" | "out" | "delivered" | "cancelled";

export interface Product {
  name: string; code: string; group: Group; perCarton: number;
  factoryPrice: number; wholesalePrice: number;
  boxId: string; cartonId: string; opening: number; minStock: number;
  inStore: boolean; active: boolean;
}
export interface Packaging { name: string; code: string; kind: "box" | "carton"; price: number; opening: number; minStock: number }
export interface Party {
  name: string; shop?: string; type: PartyType; phone: string; area: string; address?: string;
  credit?: boolean; creditLimit?: number; creditDays?: number; opening: number;
}
export interface InvoiceLine { ref: string; name: string; cartons: number; qty: number; price: number; total: number }
export interface Invoice {
  type: InvoiceType; no: string; date: string; partyId: string; location?: string;
  payType?: "cash" | "credit"; dueDate?: string; lines: InvoiceLine[]; discount?: number;
  status?: InvoiceStatus; driver?: string; createdAt?: string; note?: string;
}
export interface Payment { partyId: string; date: string; amount: number; method: string; note?: string; vanId?: string; invoiceId?: string; createdAt?: string }
export interface Transfer { date: string; from: string; to: string; lines: { ref: string; name: string; cartons: number; qty: number }[]; createdAt?: string }
export interface Expense { date: string; category: string; amount: number; vanId?: string; note?: string; createdAt?: string }
export interface VanLog { vanId: string; date: string; time: string; kind: string; place?: string; partyId?: string; note?: string }
export interface Van { name: string; driver: string; active: boolean }

export interface Order { code: string; name: string; phone: string; area: string; note: string; lines: { ref: string; cartons: number }[]; status: "new" | "converted" | "cancelled"; invoiceId?: string }

export interface Adjustment { date: string; kind: "product" | "pack"; ref: string; loc?: string; delta: number; reason: string }
export interface VanDay { vanId: string; date: string; driver: string; kmStart: number; kmEnd: number; cash: number; note: string }
export interface Quote { no: string; date: string; customer: string; days: number; note: string; lines: { ref: string; price: number }[] }

export interface DB {
  adjustments: Record<string, Adjustment>;
  vandays: Record<string, VanDay>;
  quotes: Record<string, Quote>;
  orders: Record<string, Order>;
  products: Record<string, Product>;
  packaging: Record<string, Packaging>;
  parties: Record<string, Party>;
  invoices: Record<string, Invoice>;
  payments: Record<string, Payment>;
  transfers: Record<string, Transfer>;
  expenses: Record<string, Expense>;
  vanlog: Record<string, VanLog>;
  vans: Record<string, Van>;
  settings: { company: { phone: string; address: string; terms: string } };
}
