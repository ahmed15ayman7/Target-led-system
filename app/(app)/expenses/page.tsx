import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/auth';
import { money, num, todayCairo } from '@/lib/format';
import { loadExpenses, loadVans } from '@/lib/data';
import { Card, Empty, Pill, Tile } from '@/components/ui';

export const dynamic = 'force-dynamic';

const CATEGORIES = [
  'بنزين وسولار', 'صيانة العربية', 'أكل ومشروبات', 'يوميات ومرتبات', 'نقل وشحن',
  'كارتة ومواقف', 'إيجار ومرافق', 'مصاريف شخصيه', 'نثريات', 'أخرى',
];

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

  const [expenses, vans] = await Promise.all([loadExpenses(db, { from, to }), loadVans(db, true)]);
  const vanMap = new Map(vans.map((v) => [v.id, v.name]));
  const total = expenses.reduce((s, e) => s + Number(e.amount), 0);

  const byCategory = new Map<string, number>();
  for (const e of expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + Number(e.amount));
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);

  async function addExpense(formData: FormData) {
    'use server';
    const auth2 = await requireAuth();
    const amount = num(String(formData.get('amount') ?? ''));
    const category = String(formData.get('category') ?? '').trim();
    if (!category || amount <= 0) return;
    await auth2.db.from('expenses').insert({
      date: String(formData.get('date') ?? today),
      category,
      amount,
      van_id: (String(formData.get('van_id') ?? '') || null) as string | null,
      note: String(formData.get('note') ?? '') || null,
    });
    revalidatePath('/expenses');
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>المصاريف</h2>
          <p>{ym} · {expenses.length} مصروف</p>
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
      </div>

      <div className="grid g2">
        <Card title="مصروف جديد">
          <form action={addExpense} className="pad form-row">
            <div className="field">
              <label>التاريخ</label>
              <input type="date" name="date" defaultValue={today} />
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
          {expenses.length === 0 ? (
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
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((e) => (
                    <tr key={e.id}>
                      <td data-label="التاريخ" className="ltr">{e.date.slice(8)}/{e.date.slice(5, 7)}</td>
                      <td data-label="البند">
                        {e.category}
                        {e.note ? <div className="sub">{e.note}</div> : null}
                      </td>
                      <td data-label="على">{e.van_id ? vanMap.get(e.van_id) ?? 'عربية' : 'عام'}</td>
                      <td data-label="المبلغ" className="n">{money(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td data-label="التاريخ" colSpan={3}>الإجمالي</td>
                    <td data-label="البند" className="n">{money(total)}</td>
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
