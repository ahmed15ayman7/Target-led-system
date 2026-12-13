import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/auth';
import { money, num, todayCairo } from '@/lib/format';
import { loadExpenses, loadVans } from '@/lib/data';
import { Card, Empty, Pill, Tile } from '@/components/ui';
import ExpenseEditor from '@/components/ExpenseEditor';

export const dynamic = 'force-dynamic';

const CATEGORIES = [
  'بنزين وسولار', 'صيانة العربية', 'أكل ومشروبات', 'يوميات ومرتبات', 'نقل وشحن',
  'كارتة ومواقف', 'إيجار ومرافق', 'مصاريف شخصيه', 'مصاريف سواق', 'نثريات', 'أخرى',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** a timestamp shown in Cairo time as dd/mm hh:mm */
function when(iso: string): string {
  const d = new Date(new Date(iso).toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const ACTION_WORD: Record<string, string> = {
  update: 'اتعدّل',
  cancel: 'اتلغى',
  restore: 'اترجع',
  create: 'اتسجل',
};

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const auth = await requireAuth();
  const db = auth.db;
  const { month } = await searchParams;
  const today = todayCairo();
  const ym = month && /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
  const from = ym + '-01';
  // the last day of the month as written, not a fixed 31: November has 30 and
  // '2026-11-31' is not a date Postgres will accept
  const [yy, mm] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const to = `${ym}-${String(lastDay).padStart(2, '0')}`;

  const [rows, vans] = await Promise.all([
    loadExpenses(db, { from, to, includeCancelled: true }),
    loadVans(db, true),
  ]);
  const vanMap = new Map(vans.map((v) => [v.id, v.name]));

  // a cancelled expense stays in the list but is not spending: totals skip it
  const expenses = rows.filter((e) => !e.cancelled_at);
  const cancelledRows = rows.filter((e) => e.cancelled_at);
  const total = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const cancelledTotal = cancelledRows.reduce((s, e) => s + Number(e.amount), 0);

  const byCategory = new Map<string, number>();
  for (const e of expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + Number(e.amount));
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);

  // who changed what, for the line under each row
  const ids = rows.map((e) => e.id);
  const { data: editRows } = ids.length
    ? await db
        .from('expense_edits')
        .select('expense_id,action,changed_at,changed_by')
        .in('expense_id', ids)
        .order('changed_at', { ascending: false })
    : { data: [] as { expense_id: string; action: string; changed_at: string; changed_by: string | null }[] };
  const edits = (editRows ?? []) as { expense_id: string; action: string; changed_at: string; changed_by: string | null }[];
  const editorIds = [...new Set(edits.map((r) => r.changed_by).filter(Boolean))] as string[];
  const { data: people } = editorIds.length
    ? await db.from('profiles').select('id,full_name').in('id', editorIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const nameOf = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  const lastChange = new Map<string, string>();
  for (const r of edits) {
    if (lastChange.has(r.expense_id) || r.action === 'create') continue;
    const who = r.changed_by ? nameOf.get(r.changed_by) ?? 'مستخدم' : 'مستخدم';
    lastChange.set(r.expense_id, `${ACTION_WORD[r.action] ?? r.action} · ${who} · ${when(r.changed_at)}`);
  }

  const canCancel = auth.profile.role === 'owner' || auth.profile.role === 'accountant';

  async function addExpense(formData: FormData) {
    'use server';
    const auth2 = await requireAuth();
    const amount = num(String(formData.get('amount') ?? ''));
    const category = String(formData.get('category') ?? '').trim();
    if (!category || amount <= 0) return;
    // through save_expense so the entry is written with its audit row
    const { error } = await auth2.db.rpc('save_expense', {
      p: {
        date: String(formData.get('date') ?? today),
        category,
        amount,
        van_id: (String(formData.get('van_id') ?? '') || null) as string | null,
        note: String(formData.get('note') ?? '') || null,
      },
    });
    if (error) throw new Error(error.message);
    revalidatePath('/expenses');
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>المصاريف</h2>
          <p>{ym} · {expenses.length} مصروف{cancelledRows.length ? ` · ${cancelledRows.length} ملغى` : ''}</p>
        </div>
        <div className="actions">
          <form action="/expenses" method="get">
            <input type="month" name="month" defaultValue={ym} />
            <button className="btn sm" type="submit">اعرض</button>
          </form>
        </div>
      </div>

      <div className="tiles">
        <Tile label="إجمالي الشهر" value={money(total)} tone="lead" />
        {categories.slice(0, 3).map(([name, value]) => (
          <Tile key={name} label={name} value={money(value)} />
        ))}
        {cancelledRows.length ? (
          <Tile
            label="ملغى (مش محسوب)"
            value={money(cancelledTotal)}
            note={`${cancelledRows.length} مصروف ملغى`}
          />
        ) : null}
      </div>

      <div className="grid g2">
        <Card title="مصروف جديد">
          <form action={addExpense} className="pad form-row">
            <div className="field">
              <label>التاريخ</label>
              <input lang="en-GB" type="date" name="date" defaultValue={today} />
            </div>
            <div className="field">
              <label>البند</label>
              <input name="category" list="exp-cats" required placeholder="بنزين وسولار" />
              <datalist id="exp-cats">
                {CATEGORIES.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div className="field">
              <label>المبلغ</label>
              <input name="amount" inputMode="decimal" required />
            </div>
            <div className="field">
              <label>على العربية</label>
              <select name="van_id" defaultValue="">
                <option value="">عام (مش على عربية)</option>
                {vans.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field span">
              <label>ملاحظة</label>
              <input name="note" />
            </div>
            <div className="span">
              <button className="btn primary" type="submit">حفظ المصروف</button>
            </div>
          </form>
        </Card>

        <Card title={`مصاريف ${ym}`}>
          {rows.length === 0 ? (
            <Empty title="مفيش مصاريف الشهر ده">سجّل أول مصروف من الفورم اللي جنبك.</Empty>
          ) : (
            <div className="tbl-wrap cards">
              <table>
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>البند</th>
                    <th>على</th>
                    <th className="n">المبلغ</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => {
                    const off = Boolean(e.cancelled_at);
                    return (
                      <tr key={e.id} style={off ? { opacity: 0.55 } : undefined}>
                        <td data-label="التاريخ" className="ltr">{e.date.slice(8)}/{e.date.slice(5, 7)}</td>
                        <td data-label="البند">
                          {off ? <s>{e.category}</s> : e.category}
                          {off ? <Pill tone="mute">ملغى</Pill> : null}
                          {e.note ? <div className="sub">{e.note}</div> : null}
                          {off && e.cancel_reason ? <div className="sub">سبب الإلغاء: {e.cancel_reason}</div> : null}
                          {lastChange.get(e.id) ? <div className="sub">{lastChange.get(e.id)}</div> : null}
                        </td>
                        <td data-label="على">{e.van_id ? vanMap.get(e.van_id) ?? 'عربية' : 'عام'}</td>
                        <td data-label="المبلغ" className="n">{money(e.amount)}</td>
                        <td className="no-print">
                          <ExpenseEditor
                            expense={e}
                            vans={vans}
                            lastEdit={lastChange.get(e.id) ?? null}
                            canCancel={canCancel}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td data-label="التاريخ" colSpan={3}>الإجمالي (من غير الملغى)</td>
                    <td data-label="البند" className="n">{money(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      </div>

      {categories.length ? (
        <Card title="تجميع حسب البند">
          <div className="list">
            {categories.map(([name, value]) => (
              <div className="row" key={name}>
                <div className="grow">{name}</div>
                <Pill tone="mute">{money(value)}</Pill>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </>
  );
}
