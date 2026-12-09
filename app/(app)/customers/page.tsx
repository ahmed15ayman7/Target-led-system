import Link from 'next/link';
import { requireAuth } from '@/lib/auth';
import { localPhone, money, dmy } from '@/lib/format';
import { loadBalances, loadParties } from '@/lib/data';
import { loadOpenAll } from '@/lib/data-extra';
import { todayCairo } from '@/lib/format';
import { Card, Empty, Pill } from '@/components/ui';
import PartyForm from '@/components/PartyForm';

export const dynamic = 'force-dynamic';

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; area?: string }>;
}) {
  const auth = await requireAuth();
  const db = auth.db;
  const { q, area } = await searchParams;
  const today = todayCairo();

  const [parties, balances, open] = await Promise.all([
    loadParties(db, 'customer'),
    loadBalances(db),
    loadOpenAll(db),
  ]);

  const balanceMap = new Map(balances.map((b) => [b.party_id, Number(b.balance)]));
  const lastDeal = new Map(balances.map((b) => [b.party_id, b.last_deal]));
  const overdueByParty = new Map<string, number>();
  for (const o of open) {
    if (o.due < today) overdueByParty.set(o.party_id, (overdueByParty.get(o.party_id) ?? 0) + 1);
  }

  const areas = [...new Set(parties.map((p) => p.area).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'ar')) as string[];
  const needle = (q ?? '').trim();
  const shown = parties.filter((p) => {
    if (area && p.area !== area) return false;
    if (!needle) return true;
    return [p.name, p.shop, p.phone, p.phone2, p.area, p.address]
      .filter(Boolean)
      .some((v) => String(v).includes(needle));
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h2>العملاء</h2>
          <p>{parties.length} عميل · الرصيد والآجل والمتأخرات في كارت واحد.</p>
        </div>
        <div className="actions">
          <Link className="btn" href="/sales?new=1">فاتورة بيع</Link>
          <PartyForm canCredit={auth.profile.role === 'owner' || auth.profile.role === 'accountant'} />
        </div>
      </div>

      <form className="chips" style={{ marginBottom: 14 }} action="/customers" method="get">
        <input className="search" name="q" defaultValue={needle} placeholder="دور بالاسم أو المحل أو الموبايل" />
        <select name="area" defaultValue={area ?? ''} className="search" style={{ maxWidth: 180 }}>
          <option value="">كل المناطق</option>
          {areas.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <button className="btn sm" type="submit">فلتر</button>
        {needle || area ? <Link className="btn sm ghost" href="/customers">مسح</Link> : null}
      </form>

      {shown.length === 0 ? (
        <Card>
          <Empty title="مفيش عملاء بالفلتر ده">جرّب بحث تاني، أو ضيف عميل من فاتورة بيع جديدة.</Empty>
        </Card>
      ) : (
        <div className="ccards">
          {shown.map((p) => {
            const bal = balanceMap.get(p.id) ?? 0;
            const late = overdueByParty.get(p.id) ?? 0;
            return (
              <Link className="ccard" key={p.id} href={`/customers/${p.id}`}>
                <div className="top">
                  <div>
                    <div className="nm">{p.name}</div>
                    {p.shop ? <div className="sub">{p.shop}</div> : null}
                  </div>
                  <div className="bal">
                    {bal > 0 ? <Pill tone="warn">{money(bal)}</Pill> : bal < 0 ? <Pill tone="info">{money(bal)}</Pill> : <Pill tone="mute">صفر</Pill>}
                  </div>
                </div>
                <div className="meta">
                  {p.phone ? <span className="ltr">{localPhone(p.phone)}</span> : null}
                  {p.area ? <span>{p.area}</span> : null}
                  <span>{p.credit_allowed ? 'آجل' : 'كاش'}</span>
                  {late ? <Pill tone="bad">{late} متأخرة</Pill> : null}
                </div>
                {p.address ? <div className="sub">{p.address}</div> : null}
                <div className="sub">
                  {lastDeal.get(p.id) ? `آخر تعامل ${dmy(lastDeal.get(p.id))}` : 'مفيش تعامل لسه'}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
