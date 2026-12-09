/** Numbers, dates and phones — rules §15 of docs/02-business-rules.md. */

const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** Accepts Arabic-Indic digits in any numeric input. */
export function digits(input: string | number | null | undefined): string {
  return String(input ?? '').replace(AR_DIGITS, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

export function num(input: string | number | null | undefined, fallback = 0): number {
  if (input === null || input === undefined || input === '') return fallback;
  const n = Number(digits(input).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

export function r2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** 1234.5 → "1,234.5" (up to two decimals, no trailing zeros). */
export function fmt(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** 1234.5 → "1,235" (whole units, used for cartons and pieces). */
export function fmt0(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/** Money always carries the currency and up to two decimals. */
export function money(n: number | null | undefined): string {
  return fmt(n) + ' ج.م';
}

const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** Cairo-local "today" as yyyy-mm-dd. */
export function todayCairo(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  return parts;
}

/** A timestamptz → Cairo wall-clock "11:17 م", the shape the price list header shows. */
export function clockCairo(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'ص' : 'م'}`;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** yyyy-mm-dd → d/m/yyyy */
export function dmy(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${Number(d)}/${Number(m)}/${y}`;
}

export function weekdayAr(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  return AR_DAYS[d.getUTCDay()];
}

export function monthAr(iso: string): string {
  const [, m] = iso.slice(0, 10).split('-');
  return AR_MONTHS[Number(m) - 1];
}

export function longDateAr(iso: string): string {
  return `${weekdayAr(iso)} ${dmy(iso)}`;
}

/** 01xxxxxxxxx / +201xxxxxxxxx / 00201… → +201xxxxxxxxx */
export function toE164(input: string): string {
  let s = digits(input).replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (s.startsWith('+')) return s;
  if (s.startsWith('0')) return '+20' + s.slice(1);
  if (s.startsWith('20')) return '+' + s;
  return '+' + s;
}

/** +201xxxxxxxxx → 01xxxxxxxxx for display. */
export function localPhone(input: string | null | undefined): string {
  const s = digits(input ?? '').replace(/[^\d+]/g, '');
  if (s.startsWith('+20')) return '0' + s.slice(3);
  if (s.startsWith('20') && s.length > 10) return '0' + s.slice(2);
  return s;
}

/** wa.me link — rules §15. */
export function waLink(phone: string | null | undefined, text?: string): string {
  const bare = digits(phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const withCode = bare.startsWith('20') ? bare : '20' + bare;
  const q = text ? '?text=' + encodeURIComponent(text) : '';
  return `https://wa.me/${withCode}${q}`;
}

/** 2026-12 → "ديسمبر 2026" */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  return `${AR_MONTHS[Number(m) - 1]} ${y}`;
}
