import type { Expense, InvoiceLine, InvoiceRow, Packaging, Payment, Product } from '@/lib/types';
import { money, r2 } from '@/lib/format';

/** Pure mirrors of the prototype's calc() helpers, for previews and warnings.
 *  Anything that decides a stored number comes from the SQL views instead. */

export function lineTotal(l: Pick<InvoiceLine, 'qty' | 'price' | 'total'>): number {
  return l.total !== null && l.total !== undefined ? Number(l.total) : r2(Number(l.qty) * Number(l.price));
}

/** طرق الدفع الحقيقية. أي «دفعة» بطريقة تانية (زي رصيد لصالحنا) هي تصحيح
 *  رصيد مش فلوس اتحركت، فمش بتدخل في الخزنة ولا في تقارير النقدية. */
export const PAY_METHODS = ['كاش', 'إنستاباي', 'فودافون كاش', 'تحويل بنكي', 'شيك'];

export function isRealPayment(method: string | null | undefined): boolean {
  return !!method && PAY_METHODS.includes(method);
}

export function invoiceTotal(inv: Pick<InvoiceRow, 'discount'>, lines: InvoiceLine[]): number {
  return r2(lines.reduce((s, l) => s + lineTotal(l), 0) - Number(inv.discount || 0));
}

/** rules §2: unit cost = factory price + box + carton share, and NULL when either
 *  packaging item is missing or unpriced. A cost that quietly drops the packaging is
 *  how a margin gets overstated; callers must show "unknown" rather than zero. */
export function unitCostParts(
  product: Product | undefined,
  packaging: Map<string, Packaging>,
): { piece: number | null; carton: number | null; pack: number | null; unit: number | null; known: boolean } {
  if (!product) return { piece: null, carton: null, pack: null, unit: null, known: false };
  const box = product.box_id ? packaging.get(product.box_id) : undefined;
  const carton = product.carton_id ? packaging.get(product.carton_id) : undefined;
  // التغليف المسجّل بسعر صفر تغليف معروف: الصنف اللي بيتباع من غير علبة ولا
  // كرتونة تكلفته سعر المصنع بس، مش «مجهولة».
  const piece = box ? Number(box.price) : null;
  const cartonPrice = carton ? Number(carton.price) : null;
  const perCarton = Number(product.per_carton || 1) || 1;
  if (piece === null || cartonPrice === null) {
    return { piece, carton: cartonPrice, pack: null, unit: null, known: false };
  }
  const pack = r2(piece + cartonPrice / perCarton);
  return { piece, carton: cartonPrice, pack, unit: r2(Number(product.factory_price || 0) + pack), known: true };
}

export function unitCost(product: Product | undefined, packaging: Map<string, Packaging>): number {
  const parts = unitCostParts(product, packaging);
  if (parts.unit !== null) return parts.unit;
  return Number(product?.factory_price || 0);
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

/** rules §8, same logic as the open_invoices() SQL function: a payment settles
 *  the invoice it is linked to, and only payments with no invoice (plus a credit
 *  opening balance) are spread over the oldest open invoices first. */
export function openInvoices(
  party: { id: string; opening_balance: number; credit_days: number },
  invoices: InvoiceRow[],
  linesByInvoice: Map<string, InvoiceLine[]>,
  payments: Payment[],
  today: string,
): OpenInvoice[] {
  const mine = payments.filter((p) => p.party_id === party.id);
  let unallocated = mine
    .filter((p) => !p.invoice_id)
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  let opening = Number(party.opening_balance || 0);
  if (opening < 0) {
    unallocated += -opening;
    opening = 0;
  }
  unallocated -= Math.min(unallocated, opening);

  const out: OpenInvoice[] = [];
  const rows = invoices
    .filter((i) => i.party_id === party.id && i.type === 'sale' && i.status !== 'cancelled')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const inv of rows) {
    const total = invoiceTotal(inv, linesByInvoice.get(inv.id) ?? []);
    const paidLinked = mine
      .filter((p) => p.invoice_id === inv.id)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    let rest = r2(total - paidLinked);
    if (rest > 0.009) {
      const cover = Math.min(unallocated, rest);
      unallocated -= cover;
      rest = r2(rest - cover);
    }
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
  /** true when a sold product had no priced packaging, so gross is a floor not a fact */
  costUnknown: boolean;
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
  let costUnknown = false;
  for (const { inv, lines } of input.sales) {
    const total = invoiceTotal(inv, lines);
    if (inv.pay_type === 'credit') creditSales += total;
    else cashSales += total;
    for (const l of lines) {
      if (l.product_id) {
        // the line carries the cost it was sold at; only lines from before that
        // snapshot existed fall back to today's prices
        if (l.cost != null) {
          cost += Number(l.qty) * Number(l.cost);
        } else {
          const product = input.products.get(l.product_id);
          const parts = unitCostParts(product, input.packaging);
          if (!parts.known) costUnknown = true;
          cost += Number(l.qty) * (parts.unit ?? Number(product?.factory_price || 0));
        }
      }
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
    costUnknown,
    gross: r2(cashSales + creditSales - cost),
    netCash: r2(collected - expenses),
  };
}

/** The purchase message for a supplier document: no customer wording, his transfer
 *  numbers and what is still owed to him. Same plain text shape as the sale message. */
export function purchaseMessage(
  inv: Pick<InvoiceRow, 'no' | 'date' | 'pay_type' | 'due_date' | 'discount'>,
  lines: InvoiceLine[],
  party: { name?: string | null; address?: string | null; area?: string | null } | undefined,
  paid: number,
  rest: number,
  balance: number,
  methods: { method: string; number: string }[],
  receiver: string,
  companyName: string,
): string {
  const d = (iso: string | null | undefined) => {
    if (!iso) return '';
    const [y, m, day] = iso.slice(0, 10).split('-');
    return `${Number(day)}/${Number(m)}/${y}`;
  };
  const METHOD: Record<string, string> = {
    instapay: 'إنستاباي',
    vodafone_cash: 'فودافون كاش',
    bank: 'تحويل بنكي',
    other: 'تحويل',
  };
  const place = [party?.address ?? party?.area].filter(Boolean).join(' · ');
  const rows: string[] = [
    `*${companyName}*`,
    `فاتورة شراء رقم ${inv.no} · ${d(inv.date)}`,
    `المورد: ${party?.name ?? ''}${place ? ' · ' + place : ''}`,
  ];
  if (receiver) rows.push(`المستلم: ${receiver}`);
  rows.push(`الدفع: ${inv.pay_type === 'credit' ? 'آجل حتى ' + d(inv.due_date ?? inv.date) : 'كاش'}`);
  rows.push('—————');
  for (const l of lines) {
    const cartons = Number(l.cartons) ? Number(l.cartons) + ' كرتونة · ' : '';
    rows.push(`${l.name} | ${cartons}${Number(l.qty)} قطعة × ${Number(l.price)} = ${Number(l.total)}`);
  }
  rows.push('—————');
  if (Number(inv.discount)) rows.push(`خصم: ${Number(inv.discount)}`);
  rows.push(`الإجمالي: ${money(invoiceTotal(inv, lines))}`);
  rows.push(`المدفوع على الفاتورة: ${money(paid)}`);
  rows.push(`الباقي على الفاتورة: ${money(rest)}`);
  rows.push(`إجمالي المستحق للمورد: ${money(balance)}`);
  if (methods.length) {
    rows.push('—————');
    rows.push('تحويلات المورد:');
    for (const m of methods) rows.push(`${METHOD[m.method] ?? m.method}: ${m.number}`);
  }
  return rows.join('\n');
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
