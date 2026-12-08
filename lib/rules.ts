import type { Expense, InvoiceLine, InvoiceRow, Packaging, Payment, Product } from '@/lib/types';
import { money, r2 } from '@/lib/format';

/** Pure mirrors of the prototype's calc() helpers, for previews and warnings.
 *  Anything that decides a stored number comes from the SQL views instead. */

export function lineTotal(l: Pick<InvoiceLine, 'qty' | 'price' | 'total'>): number {
  return l.total !== null && l.total !== undefined ? Number(l.total) : r2(Number(l.qty) * Number(l.price));
}

export function invoiceTotal(inv: Pick<InvoiceRow, 'discount'>, lines: InvoiceLine[]): number {
  return r2(lines.reduce((s, l) => s + lineTotal(l), 0) - Number(inv.discount || 0));
}

/** rules §2: unit cost = factory price + box + carton share */
export function unitCost(product: Product | undefined, packaging: Map<string, Packaging>): number {
  if (!product) return 0;
  const box = product.box_id ? packaging.get(product.box_id) : undefined;
  const carton = product.carton_id ? packaging.get(product.carton_id) : undefined;
  return (
    Number(product.factory_price || 0) +
    (box ? Number(box.price || 0) : 0) +
    (carton ? Number(carton.price || 0) / Number(product.per_carton || 1) : 0)
  );
}

export function packCost(product: Product | undefined, packaging: Map<string, Packaging>): number {
  return unitCost(product, packaging) - Number(product?.factory_price || 0);
}

export function dueOf(inv: InvoiceRow, party: { credit_days?: number } | undefined): string {
  if (inv.due_date) return inv.due_date;
  if (inv.pay_type === 'credit') {
    const days = Number(party?.credit_days || 0) || 15;
    const d = new Date(inv.date + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  return inv.date;
}

export type OpenInvoice = {
  invoice: InvoiceRow;
  rest: number;
  due: string;
  overdue: boolean;
};

/** rules §8, same FIFO as the open_invoices() SQL function. */
export function openInvoices(
  party: { id: string; opening_balance: number; credit_days: number },
  invoices: InvoiceRow[],
  linesByInvoice: Map<string, InvoiceLine[]>,
  payments: Payment[],
  today: string,
): OpenInvoice[] {
  let paid = payments
    .filter((p) => p.party_id === party.id)
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  let opening = Number(party.opening_balance || 0);
  if (opening < 0) {
    paid += -opening;
    opening = 0;
  }
  paid -= Math.min(paid, opening);

  const out: OpenInvoice[] = [];
  const rows = invoices
    .filter((i) => i.party_id === party.id && i.type === 'sale' && i.status !== 'cancelled')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const inv of rows) {
    const total = invoiceTotal(inv, linesByInvoice.get(inv.id) ?? []);
    const cover = Math.min(paid, total);
    paid -= cover;
    const rest = r2(total - cover);
    if (rest > 0.009) {
      const due = dueOf(inv, party);
      out.push({ invoice: inv, rest, due, overdue: due < today });
    }
  }
  return out;
}

export type DayTotals = {
  cashSales: number;
  creditSales: number;
  sales: number;
  collected: number;
  paidOut: number;
  expenses: number;
  cost: number;
  gross: number;
  netCash: number;
};

export function dayTotals(input: {
  sales: { inv: InvoiceRow; lines: InvoiceLine[] }[];
  customerPayments: Payment[];
  supplierPayments: Payment[];
  expenses: Expense[];
  products: Map<string, Product>;
  packaging: Map<string, Packaging>;
}): DayTotals {
  let cashSales = 0;
  let creditSales = 0;
  let cost = 0;
  for (const { inv, lines } of input.sales) {
    const total = invoiceTotal(inv, lines);
    if (inv.pay_type === 'credit') creditSales += total;
    else cashSales += total;
    for (const l of lines) {
      if (l.product_id) cost += Number(l.qty) * unitCost(input.products.get(l.product_id), input.packaging);
    }
  }
  const collected = input.customerPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const paidOut = input.supplierPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const expenses = input.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  return {
    cashSales: r2(cashSales),
    creditSales: r2(creditSales),
    sales: r2(cashSales + creditSales),
    collected: r2(collected),
    paidOut: r2(paidOut),
    expenses: r2(expenses),
    cost: r2(cost),
    gross: r2(cashSales + creditSales - cost),
    netCash: r2(collected - expenses),
  };
}

/** The invoice message the team pastes into WhatsApp (rules §5, prototype invoiceText). */
export function invoiceMessage(
  inv: Pick<InvoiceRow, 'no' | 'date' | 'pay_type' | 'due_date' | 'discount'>,
  lines: InvoiceLine[],
  party: { name?: string | null; shop?: string | null } | undefined,
  balance: number,
): string {
  const d = (iso: string | null | undefined) => {
    if (!iso) return '';
    const [y, m, day] = iso.slice(0, 10).split('-');
    return `${Number(day)}/${Number(m)}/${y}`;
  };
  const rows: string[] = [
    '*تارجت للأدوات الكهربائية*',
    `فاتورة رقم ${inv.no} · ${d(inv.date)}`,
    `السادة: ${party?.name ?? ''}${party?.shop ? ' · ' + party.shop : ''}`,
    `الدفع: ${inv.pay_type === 'credit' ? 'آجل حتى ' + d(inv.due_date ?? inv.date) : 'كاش'}`,
    '—————',
  ];
  for (const l of lines) {
    const cartons = Number(l.cartons) ? Number(l.cartons) + ' كرتونة · ' : '';
    rows.push(`${l.name} | ${cartons}${Number(l.qty)} قطعة × ${Number(l.price)} = ${Number(l.total)}`);
  }
  rows.push('—————');
  if (Number(inv.discount)) rows.push(`خصم: ${Number(inv.discount)}`);
  rows.push(`الإجمالي: ${money(invoiceTotal(inv, lines))}`);
  rows.push(`رصيدكم الحالي: ${money(balance)}`);
  rows.push('شكراً لتعاملكم معنا');
  return rows.join('\n');
}
