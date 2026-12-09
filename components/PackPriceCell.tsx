'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setPackagingPrice } from '@/app/actions';
import { money, num } from '@/lib/format';

/**
 * The price of one packaging item: the box that goes on a piece, or the carton the
 * pieces are packed in. This is the number the price list's تغليف/قطعة column is built
 * from, so it is edited here once and every product using it follows.
 */
export default function PackPriceCell({
  id,
  price,
  canEdit,
  name,
}: {
  id: string;
  price: number;
  canEdit: boolean;
  name: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!canEdit) return <>{price ? money(price) : '—'}</>;

  const commit = (raw: string) => {
    const value = num(raw);
    if (raw.trim() === '' || !Number.isFinite(value) || value === Number(price)) return;
    if (value < 0) {
      setError('السعر مش ممكن يكون بالسالب.');
      return;
    }
    setError(null);
    start(async () => {
      const res = await setPackagingPrice({ packaging_id: id, price: value });
      if (!res.ok) {
        setError(res.error ?? 'مش قادر أحفظ سعر التغليف.');
        return;
      }
      setDraft(null);
      router.refresh();
    });
  };

  return (
    <>
      <input
        value={draft ?? (price ? String(price) : '')}
        inputMode="decimal"
        style={{ width: 78 }}
        disabled={pending}
        title={`سعر ${name} — بيتحفظ لما تطلع من الخانة أو تدوس Enter`}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      {error ? <div className="sub" style={{ color: 'var(--bad)' }}>{error}</div> : null}
    </>
  );
}
