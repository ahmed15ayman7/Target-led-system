'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setInvoiceCancelled, setInvoiceReceipt, setInvoiceStatus } from '@/app/actions';
import InvoiceEditor from '@/components/InvoiceEditor';
import { dmy, money } from '@/lib/format';
import type { InvoiceLine, InvoiceRow, Packaging, Party, Payment, Product, Van } from '@/lib/types';

export default function InvoiceActions(props: {
  role: string;
  invoice: InvoiceRow & { invoice_lines: InvoiceLine[] };
  text: string;
  phone: string | null;
  products: Product[];
  packaging: Packaging[];
  parties: Party[];
  vans: Van[];
  stock: Record<string, number>;
  today: string;
  overdueByParty: Record<string, number>;
  canEdit: boolean;
  canDelete: boolean;
  balance: number;
  payments?: Payment[];
  purchase?: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const [sureReceipt, setSureReceipt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const inv = props.invoice;
  const cancelled = inv.status === 'cancelled';
  const received = inv.received_confirmed !== false;

  const wa = (() => {
    const digits = (props.phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
    const withCode = digits.startsWith('20') ? digits : '20' + digits;
    return `https://wa.me/${withCode}?text=` + encodeURIComponent(props.text);
  })();

  return (
    <div className="actions no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {props.purchase && inv.type === 'factory' && props.canEdit ? (
        <button
          className={'btn ' + (received ? '' : 'primary')}
          type="button"
          disabled={pending}
          onClick={() => {
            if (!sureReceipt) return setSureReceipt(true);
            startTransition(async () => {
              await setInvoiceReceipt(inv.id, !received);
              setSureReceipt(false);
              router.refresh();
            });
          }}
        >
          {sureReceipt
            ? received
              ? 'متأكد؟ البضاعة هتخرج من المخزن'
              : 'متأكد؟ دوس تاني'
            : received
              ? 'إلغاء تأكيد الاستلام'
              : 'تأكيد استلام'}
        </button>
      ) : null}
      {props.canEdit && !cancelled ? (
        <button className="btn" type="button" onClick={() => setEditing(true)}>تعديل</button>
      ) : null}
      <button className="btn" type="button" onClick={() => window.print()}>طباعة / PDF</button>
      <button
        className="btn"
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(props.text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }}
      >
        {copied ? 'اتنسخ' : 'نسخ نص الفاتورة'}
      </button>
      {props.phone ? (
        <a className="btn accent" href={wa} target="_blank" rel="noreferrer">واتساب</a>
      ) : null}
      {props.canEdit && !cancelled && !props.purchase ? (
        <button
          className="btn"
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const next = inv.status === 'new' ? 'out' : inv.status === 'delivered' ? 'new' : 'delivered';
              await setInvoiceStatus(inv.id, next);
              router.refresh();
            })
          }
        >
          {inv.status === 'new' ? 'مع المندوب' : inv.status === 'out' ? 'اتسلّمت' : 'رجّعها جديدة'}
        </button>
      ) : null}
      {props.canEdit ? (
        <button
          className={'btn sm ' + (cancelled ? '' : 'danger')}
          type="button"
          disabled={pending}
          onClick={() => {
            if (!sure) return setSure(true);
            startTransition(async () => {
              await setInvoiceCancelled(inv.id, !cancelled);
              setSure(false);
              router.refresh();
            });
          }}
        >
          {sure ? 'متأكد؟ دوس تاني' : cancelled ? 'إرجاع الفاتورة' : 'إلغاء الفاتورة'}
        </button>
      ) : null}
      <span style={{ flex: 1 }} />
      <span className="sub">
        {props.purchase ? 'المستحق للمورد' : 'رصيد الحساب الحالي'}: {money(props.balance)}
      </span>

      {editing ? (
        <InvoiceEditor
          role={props.role}
          products={props.products}
          packaging={props.packaging}
          parties={props.parties}
          vans={props.vans}
          stock={props.stock}
          today={props.today}
          initial={inv}
          payments={props.payments}
          purchase={props.purchase}
          overdueByParty={props.overdueByParty}
          onClose={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

export function invoiceText(inv: InvoiceRow & { invoice_lines: InvoiceLine[] }, party: Party | undefined, balance: number) {
  const lines: string[] = [
    '*تارجت للأدوات الكهربائية*',
    `فاتورة رقم ${inv.no} · ${dmy(inv.date)}`,
    `السادة: ${party?.name ?? ''}${party?.shop ? ' · ' + party.shop : ''}`,
    `الدفع: ${inv.pay_type === 'credit' ? 'آجل حتى ' + dmy(inv.due_date ?? inv.date) : 'كاش'}`,
    '—————',
  ];
  for (const l of inv.invoice_lines ?? []) {
    lines.push(
      `${l.name} | ${Number(l.cartons) ? Number(l.cartons) + ' كرتونة · ' : ''}${Number(l.qty)} قطعة × ${Number(l.price)} = ${Number(l.total)}`,
    );
  }
  lines.push('—————');
  if (Number(inv.discount)) lines.push(`خصم: ${Number(inv.discount)}`);
  const total = (inv.invoice_lines ?? []).reduce((s, l) => s + Number(l.total), 0) - Number(inv.discount || 0);
  lines.push(`الإجمالي: ${money(total)}`);
  lines.push(`رصيدكم الحالي: ${money(balance)}`);
  lines.push('شكراً لتعاملكم معنا');
  return lines.join('\n');
}
