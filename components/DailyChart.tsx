'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { dmy, fmt0, money, weekdayAr } from '@/lib/format';

export type DayPoint = {
  date: string;
  sales: number;
  expenses: number;
  profit: number;
  invoices: number;
};

/** 2026-12-01 -> 1/12: the same day/month order the rest of the app prints. */
function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}

const GREEN = '#35D399';
const RED = '#FF6B6B';
const GOLD = '#F3C77B';

/** A "nice" axis: four equal steps up to a round top value, so the grid reads as
 *  round money and not as whatever the biggest day happened to be. */
function scaleOf(max: number) {
  if (!(max > 0)) return { top: 100, ticks: [0, 25, 50, 75, 100] };
  const raw = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const mult = [1, 2, 2.5, 5, 10].find((m) => raw <= m * mag) ?? 10;
  const step = mult * mag;
  const top = step * 4;
  return { top, ticks: [0, step, step * 2, step * 3, top] };
}

/** Catmull-Rom through the points, drawn as cubic beziers: the wave he asked for
 *  without a charting library. */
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
    const c1x = p1.x + (p2.x - p0.x) * t;
    const c1y = p1.y + (p2.y - p0.y) * t;
    const c2x = p2.x - (p3.x - p1.x) * t;
    const c2y = p2.y - (p3.y - p1.y) * t;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return d;
}

export default function DailyChart({ days }: { days: DayPoint[] }) {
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

  const h = w > 0 && w < 560 ? 250 : 340;
  const padR = w < 560 ? 44 : 58;
  const padL = 18;
  const padT = 18;
  const padB = 30;

  const geom = useMemo(() => {
    const innerW = Math.max(10, w - padL - padR);
    const innerH = Math.max(10, h - padT - padB);
    const peak = Math.max(...days.map((d) => Math.max(d.sales, d.expenses)), 0);
    const { top, ticks } = scaleOf(peak);
    const n = days.length;
    const x = (i: number) => (n <= 1 ? padL + innerW / 2 : padL + (i / (n - 1)) * innerW);
    const y = (v: number) => padT + innerH - (Math.min(v, top) / top) * innerH;
    const salesPts = days.map((d, i) => ({ x: x(i), y: y(d.sales) }));
    const expPts = days.map((d, i) => ({ x: x(i), y: y(d.expenses) }));
    const baseY = padT + innerH;
    const areaOf = (pts: { x: number; y: number }[]) =>
      pts.length ? `${smoothPath(pts)} L${pts[pts.length - 1].x.toFixed(2)},${baseY} L${pts[0].x.toFixed(2)},${baseY} Z` : '';
    return { innerW, innerH, top, ticks, x, y, salesPts, expPts, baseY, areaOf };
  }, [days, w, h, padL, padR, padT, padB]);

  // how many date labels fit without touching: one every `every` days
  const every = Math.max(1, Math.ceil(days.length / Math.max(3, Math.floor((w - padL - padR) / (w < 560 ? 58 : 74)))));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (days.length === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const span = geom.x(days.length - 1) - geom.x(0);
    const idx = span <= 0 ? 0 : Math.round(((px - geom.x(0)) / span) * (days.length - 1));
    setActive(Math.min(days.length - 1, Math.max(0, idx)));
  };

  const d = active !== null ? days[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(geom.x(active), 84), Math.max(84, w - 84)) : 0;

  return (
    <div className="chart-wrap" ref={wrapRef}>
      {w > 0 ? (
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label="مبيعات ومصاريف كل يوم"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setActive(null);
          }}
        >
          <defs>
            <linearGradient id="dch-sales" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GREEN} stopOpacity="0.42" />
              <stop offset="60%" stopColor={GREEN} stopOpacity="0.12" />
              <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="dch-exp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={RED} stopOpacity="0.34" />
              <stop offset="60%" stopColor={RED} stopOpacity="0.1" />
              <stop offset="100%" stopColor={RED} stopOpacity="0" />
            </linearGradient>
            <filter id="dch-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="3.4" />
            </filter>
          </defs>

          {/* grid + money labels on the right, where an RTL reader starts */}
          {geom.ticks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                x2={w - padR}
                y1={geom.y(t)}
                y2={geom.y(t)}
                stroke="rgba(255,255,255,.11)"
                strokeWidth="1"
                strokeDasharray={t === 0 ? undefined : '3 5'}
              />
              <text
                x={w - padR + 8}
                y={geom.y(t) + 3.5}
                fill={GOLD}
                direction="ltr"
                fontSize={w < 560 ? 9.5 : 10.5}
                opacity="0.85"
              >
                {fmt0(t)}
              </text>
            </g>
          ))}

          {/* date labels */}
          {days.map((day, i) =>
            i % every === 0 || i === days.length - 1 ? (
              <text
                key={day.date}
                x={geom.x(i)}
                y={h - 10}
                fill="rgba(255,255,255,.55)"
                direction="ltr"
                fontSize={w < 560 ? 9.5 : 10.5}
                textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
              >
                {shortDate(day.date)}
              </text>
            ) : null,
          )}

          {/* areas, then lines, so a fill never hides the other line */}
          <path d={geom.areaOf(geom.salesPts)} fill="url(#dch-sales)" />
          <path d={geom.areaOf(geom.expPts)} fill="url(#dch-exp)" />

          <path d={smoothPath(geom.expPts)} fill="none" stroke={RED} strokeWidth="2" strokeLinecap="round" />
          <path d={smoothPath(geom.salesPts)} fill="none" stroke={GREEN} strokeWidth="2.4" strokeLinecap="round" />

          {/* point markers on the days that have movement */}
          {days.map((day, i) =>
            day.sales > 0 ? (
              <circle key={'gs' + day.date} cx={geom.x(i)} cy={geom.y(day.sales)} r="2.6" fill={GREEN} opacity="0.95" />
            ) : null,
          )}
          {days.map((day, i) =>
            day.expenses > 0 ? (
              <circle key={'ge' + day.date} cx={geom.x(i)} cy={geom.y(day.expenses)} r="2.2" fill={RED} opacity="0.85" />
            ) : null,
          )}

          {/* the day under the pointer */}
          {active !== null && d ? (
            <g>
              <line
                x1={geom.x(active)}
                x2={geom.x(active)}
                y1={padT}
                y2={geom.baseY}
                stroke="rgba(255,255,255,.34)"
                strokeDasharray="3 4"
              />
              <circle cx={geom.x(active)} cy={geom.y(d.sales)} r="9" fill={GREEN} opacity="0.28" filter="url(#dch-glow)" />
              <circle cx={geom.x(active)} cy={geom.y(d.sales)} r="5" fill={GREEN} stroke="#0B1B41" strokeWidth="1.6" />
              <circle cx={geom.x(active)} cy={geom.y(d.expenses)} r="9" fill={RED} opacity="0.28" filter="url(#dch-glow)" />
              <circle cx={geom.x(active)} cy={geom.y(d.expenses)} r="4.6" fill={RED} stroke="#0B1B41" strokeWidth="1.6" />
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
            <span>مبيعات</span>
            <b className="g">{money(d.sales)}</b>
          </div>
          <div>
            <span>مصاريف</span>
            <b className="r">{money(d.expenses)}</b>
          </div>
          <div>
            <span>ربح إجمالي</span>
            <b className={d.profit < 0 ? 'r' : 'g'}>{money(d.profit)}</b>
          </div>
          <div>
            <span>صافي بعد المصاريف</span>
            <b className={d.profit - d.expenses < 0 ? 'r' : 'g'}>{money(d.profit - d.expenses)}</b>
          </div>
          <div>
            <span>فواتير</span>
            <b>{fmt0(d.invoices)}</b>
          </div>
        </div>
      ) : null}
    </div>
  );
}
