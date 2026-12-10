'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { dmy, fmt0, money, weekdayAr } from '@/lib/format';

export type ProfitPoint = {
  date: string;
  sales: number;
  expenses: number;
  profit: number; // إجمالي: المبيعات − تكلفة البضاعة
};

const GOLD = '#F3C77B';
const PALE = '#9FB8E6';

function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}

/** axis for a range that can sit either side of zero */
function scaleOf(lo: number, hi: number) {
  const min = Math.min(0, lo);
  const max = Math.max(0, hi);
  const span = max - min || 1;
  const raw = span / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const mult = [1, 2, 2.5, 5, 10].find((m) => raw <= m * mag) ?? 10;
  const step = mult * mag;
  const top = Math.ceil(max / step) * step || step;
  const bottom = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, bottom, ticks };
}

function smoothPath(pts: { x: number; y: number }[]) {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const t = 0.18;
    d += ` C${(p1.x + (p2.x - p0.x) * t).toFixed(2)},${(p1.y + (p2.y - p0.y) * t).toFixed(2)}`
      + ` ${(p2.x - (p3.x - p1.x) * t).toFixed(2)},${(p2.y - (p3.y - p1.y) * t).toFixed(2)}`
      + ` ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return d;
}

/** الأرباح: خط ذهبي للربح الإجمالي وخط فاتح للصافي بعد المصاريف، تراكمي من أول
 *  الفترة، عشان شكل الشهر يبان بدل ما يتقسم على نقط كتير. الأرقام اليومية
 *  بتظهر لما تلمس اليوم. */
export default function ProfitChart({ days }: { days: ProfitPoint[] }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const pad = parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
      setW(Math.max(0, el.clientWidth - pad));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const h = w > 0 && w < 560 ? 230 : 300;
  const padR = w < 560 ? 46 : 60;
  const padL = 18;
  const padT = 16;
  const padB = 30;

  const series = useMemo(() => {
    let g = 0;
    let n = 0;
    return days.map((d) => {
      g += d.profit;
      n += d.profit - d.expenses;
      return { ...d, grossRun: Math.round(g * 100) / 100, netRun: Math.round(n * 100) / 100 };
    });
  }, [days]);

  const geom = useMemo(() => {
    const innerW = Math.max(10, w - padL - padR);
    const innerH = Math.max(10, h - padT - padB);
    const values = series.flatMap((s) => [s.grossRun, s.netRun, 0]);
    const { top, bottom, ticks } = scaleOf(Math.min(...values), Math.max(...values));
    const n = series.length;
    const x = (i: number) => (n <= 1 ? padL + innerW / 2 : padL + (i / (n - 1)) * innerW);
    const y = (v: number) => padT + innerH - ((Math.min(Math.max(v, bottom), top) - bottom) / (top - bottom)) * innerH;
    const gross = series.map((s, i) => ({ x: x(i), y: y(s.grossRun) }));
    const net = series.map((s, i) => ({ x: x(i), y: y(s.netRun) }));
    return { innerW, innerH, ticks, x, y, gross, net, baseY: y(0) };
  }, [series, w, h, padL, padR, padT, padB]);

  const every = Math.max(1, Math.ceil(days.length / Math.max(3, Math.floor((w - padL - padR) / (w < 560 ? 58 : 74)))));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (series.length === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const span = geom.x(series.length - 1) - geom.x(0);
    const idx = span <= 0 ? 0 : Math.round(((px - geom.x(0)) / span) * (series.length - 1));
    setActive(Math.min(series.length - 1, Math.max(0, idx)));
  };

  const d = active !== null ? series[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(geom.x(active), 92), Math.max(92, w - 92)) : 0;

  return (
    <div className="chart-wrap" ref={wrapRef}>
      {w > 0 ? (
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label="الربح الإجمالي والصافي التراكمي"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setActive(null);
          }}
        >
          <defs>
            <linearGradient id="pch-gross" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GOLD} stopOpacity="0.40" />
              <stop offset="65%" stopColor={GOLD} stopOpacity="0.10" />
              <stop offset="100%" stopColor={GOLD} stopOpacity="0" />
            </linearGradient>
            <filter id="pch-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
          </defs>

          {geom.ticks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                x2={w - padR}
                y1={geom.y(t)}
                y2={geom.y(t)}
                stroke={t === 0 ? 'rgba(255,255,255,.26)' : 'rgba(255,255,255,.10)'}
                strokeDasharray={t === 0 ? undefined : '3 5'}
              />
              <text x={w - padR + 8} y={geom.y(t) + 3.5} fill={GOLD} direction="ltr" fontSize={w < 560 ? 9.5 : 10.5} opacity="0.85">
                {fmt0(t)}
              </text>
            </g>
          ))}

          {series.map((day, i) =>
            i % every === 0 || i === series.length - 1 ? (
              <text
                key={day.date}
                x={geom.x(i)}
                y={h - 10}
                fill="rgba(255,255,255,.55)"
                direction="ltr"
                fontSize={w < 560 ? 9.5 : 10.5}
                textAnchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}
              >
                {shortDate(day.date)}
              </text>
            ) : null,
          )}

          <path
            d={`${smoothPath(geom.gross)} L${geom.gross[geom.gross.length - 1].x.toFixed(2)},${geom.baseY} L${geom.gross[0].x.toFixed(2)},${geom.baseY} Z`}
            fill="url(#pch-gross)"
          />
          <path d={smoothPath(geom.gross)} fill="none" stroke={GOLD} strokeWidth="2.6" strokeLinecap="round" />
          <path d={smoothPath(geom.net)} fill="none" stroke={PALE} strokeWidth="2" strokeDasharray="6 4" strokeLinecap="round" />

          {active !== null && d ? (
            <g>
              <line x1={geom.x(active)} x2={geom.x(active)} y1={padT} y2={padT + geom.innerH} stroke="rgba(255,255,255,.34)" strokeDasharray="3 4" />
              <circle cx={geom.x(active)} cy={geom.gross[active].y} r="9" fill={GOLD} opacity="0.3" filter="url(#pch-glow)" />
              <circle cx={geom.x(active)} cy={geom.gross[active].y} r="5" fill={GOLD} stroke="#0B1B41" strokeWidth="1.6" />
              <circle cx={geom.x(active)} cy={geom.net[active].y} r="8" fill={PALE} opacity="0.28" filter="url(#pch-glow)" />
              <circle cx={geom.x(active)} cy={geom.net[active].y} r="4.4" fill={PALE} stroke="#0B1B41" strokeWidth="1.6" />
            </g>
          ) : null}
        </svg>
      ) : null}

      {d ? (
        <div className="chart-tip" style={{ left: tipLeft }}>
          <div className="ttl">
            {weekdayAr(d.date)} {dmy(d.date)}
          </div>
          <div>
            <span>ربح إجمالي اليوم</span>
            <b className={d.profit < 0 ? 'r' : 'g'}>{money(d.profit)}</b>
          </div>
          <div>
            <span>صافي اليوم</span>
            <b className={d.profit - d.expenses < 0 ? 'r' : 'g'}>{money(d.profit - d.expenses)}</b>
          </div>
          <div>
            <span>تراكمي إجمالي</span>
            <b style={{ color: GOLD }}>{money(d.grossRun)}</b>
          </div>
          <div>
            <span>تراكمي صافي</span>
            <b style={{ color: PALE }}>{money(d.netRun)}</b>
          </div>
        </div>
      ) : null}
    </div>
  );
}
