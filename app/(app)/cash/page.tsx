import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { dmy, money, r2, todayCairo } from '@/lib/format';
import { loadParties } from '@/lib/data';
import { isRealPayment } from '@/lib/rules';
import { Card, Empty, Pill, Tile } from '@/components/ui';
import { cancelCashMove } from '@/app/actions';
import CashOpeningEditor from '@/components/CashOpeningEditor';
import CashMoveForm from '@/components/CashMoveForm';

export const dynamic = 'force-dynamic';

const METHODS = ['كاش', 'إنستاباي', 'فودافون كاش', 'تحويل بنكي', 'شيك'];

type Row = {
  key: string;
  date: string;
  label: string;
  ref: string;
  href?: string;
  method: string | null;
  kind: 'collect' | 'cashsale' | 'supplier' | 'expense' | 'opening' | 'move';
  inAmount: number;
  outAmount: number;
  note: string | null;
};

/** الخزنة: every movement of money, in and out, from rows the app already holds.
 *
 *  Where each line comes from:
 *    in  — a payment recorded against a customer (a sale collection or a payment on
 *          an old balance), with its own method and date;
 *    in  — the cash of a sale with no customer. Those sales carry no payment row
 *          (there is no customer account to credit), so the invoice itself is the
 *          source: pay_type = cash, no party, and the money is the invoice total;
 *    out — an expense;
 *    out — a payment to a factory or a supplier.
 *
 *  Nothing is counted twice: a sale that has a payment row is counted from the
 *  payment, never from the invoice. The balance starts at zero on the first
 *  movement, because the app has no opening cash and no capital/withdrawal entry
 *  yet — see the note under the table. */
export default async function CashPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; method?: string }>;
}) {
  const auth = await requireRole(['owner', 'accountant']);
  const db = auth.db;
  const sp = await searchParams;
  const today = todayCairo();
  const fromParam = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : null;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  const method = sp.method && sp.method !== 'all' ? sp.method : 'all';

  const parties = await loadParties(db);
  const partyById = new Map(parties.map((p) => [p.id, p]));

  // رصيد الخزنة الافتتاحي وفلوس المالك (0024): من غيرهم الشاشة بتعرض حركة بس
  const [{ data: openData }, { data: moveData }] = await Promise.all([
    db.from('cash_openings').select('id,date,amount,note,updated_at').limit(1),
    db.from('cash_moves').select('id,date,kind,amount,note,cancelled_at').order('date', { ascending: false }),
  ]);
  // بداية الخزنة: كل حركة قبل التاريخ ده مش داخلة في الخزنة ولا في التقارير،
  // لأن النظام بدأ بعديها. الفلوس القديمة بتفضل على حسابات الموردين زي ما هي.
  const { data: startData } = await db.from('settings').select('value').eq('key', 'treasury_start').maybeSingle();
  const treasuryStart =
    ((startData?.value as { date?: string } | null)?.date && /^\d{4}-\d{2}-\d{2}$/.test((startData?.value as { date?: string }).date as string))
      ? ((startData?.value as { date: string }).date)
      : null;
  const openRow = ((openData ?? []) as { id: string; date: string; amount: number; note: string | null }[])[0] ?? null;
  const opening = openRow
    ? { id: openRow.id, date: openRow.date, amount: Number(openRow.amount), note: openRow.note }
    : null;
  const moves = ((moveData ?? []) as {
    id: string; date: string; kind: 'capital_in' | 'withdrawal'; amount: number; note: string | null; cancelled_at: string | null;
  }[]).filter((m) => !m.cancelled_at);
  // the count starts at the opening date: movements before it are already inside the
  // opening figure and counting them again would double the drawer
  const fromRaw = fromParam ?? treasuryStart ?? opening?.date ?? today.slice(0, 7) + '-01';
  // الفترة المعروضة ما تبدأش قبل بداية الخزنة
  const from = treasuryStart && fromRaw < treasuryStart ? treasuryStart : fromRaw;

  const { data: openEditData } = opening
    ? await db
        .from('cash_opening_edits')
        .select('action,before,after,reason,changed_at,changed_by')
        .order('changed_at', { ascending: false })
        .limit(20)
    : { data: [] as { action: string; before: { amount?: number | null } | null; after: { amount?: number | null } | null; reason: string | null; changed_at: string; changed_by: string | null }[] };
  const openEdits = (openEditData ?? []) as {
    action: string; before: { amount?: number | null } | null; after: { amount?: number | null } | null;
    reason: string | null; changed_at: string; changed_by: string | null;
  }[];
  const openEditorIds = [...new Set(openEdits.map((r) => r.changed_by).filter(Boolean))] as string[];
  const { data: openPeople } = openEditorIds.length
    ? await db.from('profiles').select('id,full_name').in('id', openEditorIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const openName = new Map(((openPeople ?? []) as { id: string; full_name: string | null }[]).map((x) => [x.id, x.full_name]));
  const openLast = (() => {
    const last = openEdits.find((r) => r.action !== 'create');
    if (!last) return null;
    const who = last.changed_by ? openName.get(last.changed_by) ?? 'مستخدم' : 'مستخدم';
    const fromA = Number(last.before?.amount ?? 0);
    const toA = Number(last.after?.amount ?? 0);
    const moved = fromA !== toA ? ` من ${money(fromA)} إلى ${money(toA)}` : '';
    const stamp = new Date(new Date(last.changed_at).toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
    const pad = (n: number) => String(n).padStart(2, '0');
    return `اتعدّل${moved} · ${who} · ${pad(stamp.getDate())}/${pad(stamp.getMonth() + 1)} ${pad(stamp.getHours())}:${pad(stamp.getMinutes())}${last.reason ? ' · ' + last.reason : ''}`;
  })();

  const [{ data: payData }, { data: cashSaleData }, { data: expData }] = await Promise.all([
    db
      .from('payments')
      .select('id,date,amount,method,reference,note,party_id,invoice_id')
      .order('date', { ascending: true }),
    db
      .from('invoices')
      .select('id,no,date,pay_type,status,note')
      .eq('type', 'sale')
      .is('party_id', null)
      .eq('pay_type', 'cash'),
    db
      .from('expenses')
      .select('id,date,category,amount,note,cancelled_at')
      .order('date', { ascending: true }),
  ]);

  // sale numbers and totals for the cash sales that have no payment row
  const cashSales = ((cashSaleData ?? []) as { id: string; no: string; date: string; status: string; note: string | null }[])
    .filter((i) => i.status !== 'cancelled');
  const cashSaleIds = cashSales.map((i) => i.id);
  const { data: totData } = cashSaleIds.length
    ? await db.from('v_invoice_totals').select('invoice_id,total').in('invoice_id', cashSaleIds)
    : { data: [] as { invoice_id: string; total: number }[] };
  const saleTotal = new Map<string, number>();
  for (const t of (totData ?? []) as { invoice_id: string; total: number }[]) {
    saleTotal.set(t.invoice_id, Number(t.total));
  }

  const rows: Row[] = [];

  for (const p of (payData ?? []) as {
    id: string; date: string; amount: number; method: string; reference: string | null;
    note: string | null; party_id: string | null; invoice_id: string | null;
  }[]) {
    // تصحيح رصيد مش دفعة: مالوش طريقة دفع حقيقية، فمش حركة خزنة
    if (!isRealPayment(p.method)) continue;
    const party = p.party_id ? partyById.get(p.party_id) : undefined;
    const isCustomer = party?.type === 'customer';
    const amount = Number(p.amount);
    rows.push({
      key: 'p' + p.id,
      date: p.date,
      label: isCustomer ? `تحصيل من ${party?.name ?? 'عميل'}` : `دفعة لـ${party?.name ?? 'مورد'}`,
      ref: p.invoice_id ? 'فاتورة' : 'على الحساب',
      href: p.invoice_id ? (isCustomer ? `/sales/${p.invoice_id}` : `/purchases/${p.invoice_id}`) : undefined,
      method: p.method,
      kind: isCustomer ? 'collect' : 'supplier',
      inAmount: isCustomer ? amount : 0,
      outAmount: isCustomer ? 0 : amount,
      note: p.reference ? `مرجع: ${p.reference}` : p.note,
    });
  }

  for (const s of cashSales) {
    const total = saleTotal.get(s.id) ?? 0;
    if (!total) continue;
    rows.push({
      key: 's' + s.id,
      date: s.date,
      label: 'كاش فاتورة بدون عميل',
      ref: s.no,
      href: `/sales/${s.id}`,
      method: 'كاش',
      kind: 'cashsale',
      inAmount: total,
      outAmount: 0,
      note: s.note,
    });
  }

  for (const e of (expData ?? []) as {
    id: string; date: string; category: string; amount: number; note: string | null; cancelled_at: string | null;
  }[]) {
    if (e.cancelled_at) continue; // a cancelled expense is not spending
    rows.push({
      key: 'e' + e.id,
      date: e.date,
      label: `مصروف · ${e.category}`,
      ref: 'مصروف',
      href: '/expenses',
      method: null, // expenses do not record how they were paid
      kind: 'expense',
      inAmount: 0,
      outAmount: Number(e.amount),
      note: e.note,
    });
  }

  if (opening) {
    rows.push({
      // '0' so the opening row sorts before that day's movements and the running
      // balance reads in the order the money actually happened
      key: '0open',
      date: opening.date,
      label: 'رصيد افتتاحي — اللي كان في الخزنة',
      ref: 'افتتاحي',
      method: null,
      kind: 'opening',
      inAmount: opening.amount,
      outAmount: 0,
      note: opening.note,
    });
  }
  for (const m of moves) {
    const capital = m.kind === 'capital_in';
    rows.push({
      key: 'm' + m.id,
      date: m.date,
      label: capital ? 'رأس مال دخل الخزنة' : 'سحب شخصي من الخزنة',
      ref: 'حركة خزنة',
      method: null,
      kind: 'move',
      inAmount: capital ? Number(m.amount) : 0,
      outAmount: capital ? 0 : Number(m.amount),
      note: m.note,
    });
  }

  // قبل بداية الخزنة مفيش حساب: الحركات دي بتتشال من الشاشة ومن أي رقم كاش
  if (treasuryStart) {
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (rows[i].date < treasuryStart) rows.splice(i, 1);
    }
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : 1));

  // running balance over the whole ledger, so a filtered row still shows the real
  // balance it left behind; the top figure is the balance at the end of the range
  // قبل الرصيد الافتتاحي مفيش حساب: الحركات دي داخلة في الرقم الافتتاحي نفسه
  const ledger = opening ? rows.filter((r) => r.date >= opening.date) : rows;
  let running = 0;
  const withRunning = ledger.map((r) => {
    running = r2(running + r.inAmount - r.outAmount);
    return { ...r, running };
  });
  // Two different questions, two different figures:
  //   الكاش في الدرج — physical cash only, because that is what a count of the drawer
  //   matches. A movement is cash when its method is كاش, or when it carries no method
  //   at all: expenses (they never record one), owner capital/withdrawal, and the
  //   opening balance itself, which is a cash count by definition.
  //   إجمالي الحركة بكل الطرق — everything, InstaPay, Vodafone cash, transfers and
  //   cheques included. The opening balance is left out of it: it is cash, not a
  //   movement through a payment method.
  const CASH_METHOD = 'كاش';
  const isCashRow = (r: Row) => r.kind === 'opening' || r.method === null || r.method === CASH_METHOD;
  const upto = withRunning.filter((r) => r.date <= to);
  const movementsUpto = upto.filter((r) => r.kind !== 'opening');
  const cashInUpto = r2(upto.filter((r) => r.kind !== 'opening' && isCashRow(r)).reduce((s, r) => s + r.inAmount, 0));
  const cashOutUpto = r2(upto.filter((r) => r.kind !== 'opening' && isCashRow(r)).reduce((s, r) => s + r.outAmount, 0));
  const drawer = r2((opening?.amount ?? 0) + cashInUpto - cashOutUpto);
  const allMethods = r2(movementsUpto.reduce((s, r) => s + r.inAmount - r.outAmount, 0));
  const balanceAtEnd = allMethods;
  // what the drawer figure leaves out, per method, so the screen names it
  const otherMethods = ['إنستاباي', 'فودافون كاش', 'تحويل بنكي', 'شيك'].map((m) => ({
    method: m,
    inAmount: r2(movementsUpto.filter((r) => r.method === m).reduce((s, r) => s + r.inAmount, 0)),
    outAmount: r2(movementsUpto.filter((r) => r.method === m).reduce((s, r) => s + r.outAmount, 0)),
  })).filter((x) => x.inAmount || x.outAmount);
  const balanceBefore = r2(balanceAtEnd - withRunning
    .filter((r) => r.date >= from && r.date <= to)
    .reduce((s, r) => s + r.inAmount - r.outAmount, 0));

  const inRange = withRunning.filter((r) => r.date >= from && r.date <= to);
  // the app already shows a cash figure on /home and /day: صافي النقدية = التحصيل −
  // المصاريف. This page does not replace it; it shows that number and the two things
  // it leaves out, so both screens add up to the same story.
  const collected = r2(inRange.filter((r) => r.kind === 'collect').reduce((s2, r) => s2 + r.inAmount, 0));
  const cashSaleIn = r2(inRange.filter((r) => r.kind === 'cashsale').reduce((s2, r) => s2 + r.inAmount, 0));
  const supplierOut = r2(inRange.filter((r) => r.kind === 'supplier').reduce((s2, r) => s2 + r.outAmount, 0));
  const expensesOut = r2(inRange.filter((r) => r.kind === 'expense').reduce((s2, r) => s2 + r.outAmount, 0));
  const appNetCash = r2(collected - expensesOut);
  const shown = (method === 'all' ? inRange : inRange.filter((r) => (r.method ?? 'بدون طريقة') === method)).reverse();
  const totalIn = r2(inRange.reduce((s, r) => s + r.inAmount, 0));
  const totalOut = r2(inRange.reduce((s, r) => s + r.outAmount, 0));

  async function cancelMove(formData: FormData) {
    'use server';
    const id = String(formData.get('id') ?? '');
    if (!id) return;
    await cancelCashMove(id);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>الخزنة</h2>
          <p>كل حركة فلوس داخلة أو خارجة، بالتاريخ وطريقة الدفع والرصيد بعدها.</p>
        </div>
      </div>

      <form className="filters" action="/cash" method="get">
        <div className="field">
          <label htmlFor="f-from">من</label>
          <input id="f-from" lang="en-GB" type="date" name="from" defaultValue={from} />
        </div>
        <div className="field">
          <label htmlFor="f-to">إلى</label>
          <input id="f-to" lang="en-GB" type="date" name="to" defaultValue={to} />
        </div>
        <div className="field wide">
          <label htmlFor="f-method">طريقة الدفع</label>
          <select id="f-method" name="method" defaultValue={method}>
            <option value="all">الكل</option>
            {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            <option value="بدون طريقة">بدون طريقة (مصاريف)</option>
          </select>
        </div>
        <button className="btn" type="submit">اعرض</button>
      </form>

      <div className="tiles">
        <Tile
          label="الكاش في الدرج"
          value={money(drawer)}
          tone="lead"
          note={
            opening
              ? `رصيد افتتاحي ${money(opening.amount)} + كاش داخل ${money(cashInUpto)} − كاش خارج ${money(cashOutUpto)}`
              : `كاش داخل ${money(cashInUpto)} − كاش خارج ${money(cashOutUpto)}${treasuryStart ? ` — من بداية النظام ${dmy(treasuryStart)}، ومفيش رصيد افتتاحي متسجل` : ' — مفيش رصيد افتتاحي متسجل، فالرقم حركة كاش مش عدّ الدرج'}`
          }
        />
        <Tile
          label="إجمالي الحركة بكل الطرق"
          value={money(allMethods)}
          note="شامل إنستاباي وفودافون كاش والتحويلات والشيكات — من غير الرصيد الافتتاحي"
        />
        <Tile
          label="صافي النقدية (زي الرئيسية)"
          value={money(appNetCash)}
          note="التحصيل − المصاريف"
        />
        <Tile label="كاش فواتير بدون عميل" value={money(cashSaleIn)} note="مش داخل في رقم الرئيسية" />
        <Tile label="دفعات المصنع والموردين" value={money(supplierOut)} note="مش داخلة في رقم الرئيسية" />
        <Tile
          label="صافي حركة الفترة"
          value={money(r2(totalIn - totalOut))}
          note={`داخل ${money(totalIn)} · خارج ${money(totalOut)}`}
        />
      </div>

      <Card title={`حركات الخزنة · ${dmy(from)} — ${dmy(to)}`}>
        {shown.length === 0 ? (
          <Empty title="مفيش حركات في الفترة دي">غيّر التاريخ أو طريقة الدفع.</Empty>
        ) : (
          <div className="tbl-wrap cards">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>البيان</th>
                  <th>المرجع</th>
                  <th>طريقة الدفع</th>
                  <th className="n">داخل</th>
                  <th className="n">خارج</th>
                  <th className="n">الرصيد التراكمي (كل الطرق)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.key}>
                    <td data-label="التاريخ" className="ltr">{dmy(r.date)}</td>
                    <td data-label="البيان">
                      {r.label}
                      {r.note ? <div className="sub">{r.note}</div> : null}
                    </td>
                    <td data-label="المرجع">{r.href ? <Link href={r.href} className="sub">{r.ref}</Link> : r.ref}</td>
                    <td data-label="طريقة الدفع">
                      {r.method ? r.method : <Pill tone="mute">بدون طريقة</Pill>}
                    </td>
                    <td data-label="داخل" className="n">{r.inAmount ? money(r.inAmount) : '—'}</td>
                    <td data-label="خارج" className="n">{r.outAmount ? money(r.outAmount) : '—'}</td>
                    <td data-label="الرصيد التراكمي" className="n">{money(r.running)}</td>
                    <td>
                      {r.href ? (
                        <Link className="btn sm" href={r.href}>
                          عرض
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="التاريخ" colSpan={4}>إجمالي الفترة</td>
                  <td data-label="داخل" className="n">{money(totalIn)}</td>
                  <td data-label="خارج" className="n">{money(totalOut)}</td>
                  <td data-label="الرصيد" className="n">{money(balanceAtEnd)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      <div className="grid g2">
        <Card title="رصيد الخزنة الافتتاحي">
          {auth.profile.role === 'owner' ? (
            <div className="pad">
              <CashOpeningEditor opening={opening} lastEdit={openLast} today={today} />
            </div>
          ) : (
            <div className="pad sub">
              {opening
                ? `المسجل: ${money(opening.amount)} بتاريخ ${dmy(opening.date)}. التعديل من المالك بس.`
                : 'مفيش رصيد افتتاحي متسجل. تسجيله من المالك بس.'}
            </div>
          )}
        </Card>

        <Card title="فلوس المالك (رأس مال / سحب)">
          <div className="pad">
            <CashMoveForm today={today} />
            {moves.length ? (
              <div className="list" style={{ marginTop: 10 }}>
                {moves.map((m) => (
                  <div className="row" key={m.id}>
                    <div className="grow">
                      {m.kind === 'capital_in' ? 'رأس مال دخل' : 'سحب شخصي'} · {dmy(m.date)}
                      {m.note ? <div className="sub">{m.note}</div> : null}
                    </div>
                    <Pill tone={m.kind === 'capital_in' ? 'ok' : 'bad'}>{money(Number(m.amount))}</Pill>
                    <form action={cancelMove}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="btn sm ghost" type="submit">إلغاء</button>
                    </form>
                  </div>
                ))}
              </div>
            ) : (
              <div className="sub" style={{ marginTop: 10 }}>
                مفيش حركات فلوس مالك مسجلة. الحركات دي بتتحرك في الخزنة ومش بتتحسب مصاريف ولا في الربح.
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card title="إزاي الرقم ده متكوّن">
        <div className="list">
          <div className="row">
            <div className="grow">
              <b>الكاش في الدرج</b> = رصيد افتتاحي
              {opening ? ` في ${dmy(opening.date)}` : ' (مش متسجل)'} + كاش داخل − كاش خارج
            </div>
            <Pill tone="acc">{money(drawer)}</Pill>
          </div>
          <div className="row">
            <div className="grow">
              {opening
                ? `رصيد افتتاحي — بداية الحساب، والحركات اللي قبله مش بتتحسب`
                : treasuryStart
                  ? `مفيش رصيد افتتاحي — الحساب بيبدأ من ${dmy(treasuryStart)} (أول حركة في النظام)، وأي حركة قبل التاريخ ده مش داخلة في الخزنة`
                  : 'رصيد افتتاحي — مش متسجل'}
            </div>
            <Pill tone={opening ? 'ok' : 'mute'}>{opening ? money(opening.amount) : '—'}</Pill>
          </div>
          <div className="row">
            <div className="grow">+ كاش داخل (تحصيلات كاش + كاش فواتير بدون عميل + رأس مال داخل)</div>
            <Pill tone="ok">{money(cashInUpto)}</Pill>
          </div>
          <div className="row">
            <div className="grow">− كاش خارج (مدفوعات كاش للمصنع والموردين + المصاريف + السحب الشخصي)</div>
            <Pill tone="bad">{money(cashOutUpto)}</Pill>
          </div>
          {otherMethods.length ? (
            <div className="row">
              <div className="grow">
                طرق مش داخلة في رقم الدرج:{' '}
                {otherMethods
                  .map((x) => `${x.method} ${money(r2(x.inAmount - x.outAmount))}`)
                  .join(' · ')}
              </div>
              <Pill tone="mute">بره الكاش</Pill>
            </div>
          ) : null}
          <div className="row">
            <div className="grow">
              <b>إجمالي الحركة بكل الطرق</b> — كل الطرق مع بعض، ومن غير الرصيد الافتتاحي لأنه كاش مش حركة بطريقة دفع
            </div>
            <Pill tone="info">{money(allMethods)}</Pill>
          </div>
          <div className="row">
            <div className="grow">+ رأس مال دخل الخزنة</div>
            <Pill tone="ok">{money(r2(moves.filter((m) => m.kind === 'capital_in').reduce((x, m) => x + Number(m.amount), 0)))}</Pill>
          </div>
          <div className="row">
            <div className="grow">− سحب شخصي للمالك</div>
            <Pill tone="bad">{money(r2(moves.filter((m) => m.kind === 'withdrawal').reduce((x, m) => x + Number(m.amount), 0)))}</Pill>
          </div>
          <div className="row">
            <div className="grow">صافي النقدية زي الرئيسية واليومية = التحصيل {money(collected)} − المصاريف {money(expensesOut)}</div>
            <Pill tone="info">{money(appNetCash)}</Pill>
          </div>
          <div className="row">
            <div className="grow">+ كاش فواتير البيع اللي من غير عميل (الفاتورة نفسها هي المصدر، مفيش سطر دفعة ليها)</div>
            <Pill tone="ok">{money(cashSaleIn)}</Pill>
          </div>
          <div className="row">
            <div className="grow">− دفعات المصنع والموردين (شيك، كاش، إنستاباي، فودافون كاش)</div>
            <Pill tone="bad">{money(supplierOut)}</Pill>
          </div>
          <div className="row">
            <div className="grow"><b>= إجمالي الحركة بكل الطرق</b></div>
            <Pill tone="info">{money(allMethods)}</Pill>
          </div>
          <div className="row">
            <div className="grow">
              عمود «الرصيد التراكمي» بيجمع كل الطرق مع بعض (فيه إنستاباي وفودافون والشيكات)، فآخر رقم فيه هو إجمالي الحركة
              بكل الطرق مش عدّ الدرج. اللي بيتطابق مع الدرج هو مؤشر «الكاش في الدرج» فوق. وأي كاش اتصرف أو اتحصّل من غير ما
              يتسجل مش هيظهر في الاتنين.
            </div>
          </div>
          <div className="row">
            <div className="grow">
              المصاريف مش بتسجل طريقة دفع في النظام، فبتظهر «بدون طريقة» وبتتحسب <b>كاش</b> في رقم الدرج.
              فلوس المالك (رأس مال / سحب) بتتحسب كاش برضه.
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}
