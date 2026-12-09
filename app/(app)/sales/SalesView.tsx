'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { setInvoiceCancelled, setInvoiceStatus } from '@/app/actions';
import InvoiceEditor from '@/components/InvoiceEditor';
import { dmy, fmt0, money } from '@/lib/format';
import type { InvoiceLine, InvoiceRow, Packaging, Party, Product, Van } from '@/lib/types';

export type SaleRow = InvoiceRow & {
  invoice_lines: InvoiceLine[];
  cartons: number;
  total: number;
};

const FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'out', label: 'تحت التوزيع' },
  { key: 'credit', label: 'آجل' },
  { key: 'delivered', label: 'اتسلّمت' },
  { key: 'cancelled', label: 'ملغاة' },
] as const;

const STATUS_LABEL: Record<string, string> = {
  new: 'جديدة',
  out: 'مع المندوب',
  delivered: 'اتسلّمت',
  cancelled: 'ملغاة',
};

export default function SalesView(props: {
  rows: SaleRow[];
  role: string;
  products: Product[];
  packaging: Packaging[];
  parties: Party[];
  vans: Van[];
  stock: Record<string, number>;
  today: string;
  overdueByParty: Record<string, number>;
  initialFilter: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [filter, setFilter] = useState(props.initialFilter || 'all');
  const [editing, setEditing] = useState<SaleRow | null>(null);
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [pending, startTransition] = useTransition();

  const partyMap = useMemo(() => new Map(props.parties.map((p) => [p.id, p])), [props.parties]);
  const vanMap = useMemo(() => new Map(props.vans.map((v) => [v.id, v])), [props.vans]);

  const shown = props.rows.filter((r) => {
    if (filter === 'all') return r.status !== 'cancelled';
    if (filter === 'credit') return r.pay_type === 'credit' && r.status !== 'cancelled';
    return r.status === filter;
  });

  function cycleStatus(row: SaleRow) {
    const next = row.status === 'new' ? 'out' : row.status === 'out' ? 'delivered' : 'new';
    startTransition(async () => {
      await setInvoiceStatus(row.id, next);
      router.refresh();
    });
  }

  function close() {
    setCreating(false);
    setEditing(null);
    if (params.get('new')) router.replace('/sales');
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>فواتير البيع</h2>
          <p>كاش وآجل، من المخزن أو من العربية، وحالة التوزيع بضغطة.</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setCreating(true)} type="button">فاتورة جديدة</button>
        </div>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className={'chip' + (filter === f.key ? ' on' : '')} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      <section className="card">
        {shown.length === 0 ? (
          <div className="empty">
            <b>مفيش فواتير هنا</b>
            أول ما تعمل فاتورة بيع هتظهر في الجدول ده.
          </div>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>رقم</th>
                  <th>العميل</th>
                  <th>التاريخ</th>
                  <th>من</th>
                  <th>الدفع</th>
                  <th className="n">كراتين</th>
                  <th className="n">الإجمالي</th>
                  <th>الحالة</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => {
                  const party = partyMap.get(row.party_id);
                  const van = row.van_id ? vanMap.get(row.van_id) : null;
                  return (
                    <tr key={row.id}>
                      <td className="code" data-label="رقم">{row.no}</td>
                      <td data-label="العميل">
                        <b>{party?.name ?? 'بدون عميل'}</b>
                        <div className="sub">{party?.area ?? ''}</div>
                      </td>
                      <td className="ltr" data-label="التاريخ">{dmy(row.date)}</td>
                      <td data-label="من">
                        {van ? van.name : 'المخزن'}
                        <div className="sub">{row.driver ?? van?.driver_name ?? ''}</div>
                      </td>
                      <td data-label="الدفع">
                        {row.pay_type === 'credit' ? 'آجل' : 'كاش'}
                        {row.due_date ? <div className="sub ltr">{dmy(row.due_date)}</div> : null}
                      </td>
                      <td className="n" data-label="كراتين">{fmt0(row.cartons)}</td>
                      <td className="n" data-label="الإجمالي">{money(row.total)}</td>
                      <td>
                        <button
                          type="button"
                          className={'pill ' + (row.status === 'delivered' ? 'ok' : row.status === 'out' ? 'info' : row.status === 'cancelled' ? 'bad' : 'mute')}
                          onClick={() => cycleStatus(row)}
                          disabled={pending || row.status === 'cancelled'}
                          title="دوس لتغيير الحالة"
                        >
                          {STATUS_LABEL[row.status]}
                        </button>
                      </td>
                      <td>
                        <Link className="btn sm ghost" href={`/sales/${row.id}`}>عرض</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {creating ? (
        <InvoiceEditor
          role={props.role}
          products={props.products}
          packaging={props.packaging}
          parties={props.parties}
          vans={props.vans}
          stock={props.stock}
          today={props.today}
          overdueByParty={props.overdueByParty}
          onClose={close}
        />
      ) : null}

      {editing ? (
        <InvoiceEditor
          role={props.role}
          products={props.products}
          packaging={props.packaging}
          parties={props.parties}
          vans={props.vans}
          stock={props.stock}
          today={props.today}
          initial={editing}
          overdueByParty={props.overdueByParty}
          onClose={close}
        />
      ) : null}
    </>
  );
}

export function CancelButton({ id, cancelled }: { id: string; cancelled: boolean }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className={'btn sm ' + (cancelled ? '' : 'danger')}
      disabled={pending}
      onClick={() => {
        if (!sure) return setSure(true);
        startTransition(async () => {
          await setInvoiceCancelled(id, !cancelled);
          setSure(false);
          router.refresh();
        });
      }}
    >
      {sure ? 'متأكد؟ دوس تاني' : cancelled ? 'إرجاع الفاتورة' : 'إلغاء الفاتورة'}
    </button>
  );
}
