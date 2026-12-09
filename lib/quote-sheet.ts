import { addDays, dmy, fmt, fmt0, money } from '@/lib/format';

/** The three families his catalogue is split into, as the prototype labels them. */
export const GROUPS: Record<string, string> = { lamp: 'لمبات', panel: 'بلفونيرات', other: 'أخرى' };

export type SheetLine = {
  product_id?: string;
  code: string;
  name: string;
  group: string;
  perCarton: number;
  price: number;
  cartons: number;
};

export type SheetQuote = {
  no: string;
  date: string;
  valid: number;
  customer: { name?: string; phone?: string; area?: string };
  lines: SheetLine[];
  withQty: boolean;
  discount: number;
  note?: string;
};

export type SheetCompany = { phone: string; address: string; terms: string; legal_name?: string };

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

/** The statement's own styles, taken from design/prototype/admin.html (QS_CSS). */
export const QS_CSS = `
.qs{--b:#1F4E9E;--bd:#123A7A;--a:#F08A24;--ink:#0F1B33;--mut:#5B6884;--line:#DBE2EE;background:#fff;color:var(--ink);direction:rtl;font-family:"IBM Plex Sans Arabic","Cairo",Tahoma,sans-serif;font-size:12.5px;line-height:1.5;width:100%;max-width:210mm;margin:0 auto;display:flex;flex-direction:column;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-align:start}
.qs *{box-sizing:border-box}
.qs-band{position:relative;background:#123A7A center/cover no-repeat;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:22px 28px;isolation:isolate}
.qs-band::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(to left,rgba(8,22,64,.6),rgba(8,22,64,.08))}
.qs-logo{height:62px;width:auto;display:block}
.qs-title{text-align:left}
.qs-title h1{font-family:"Cairo",sans-serif;font-weight:800;font-size:30px;line-height:1.15;margin:0}
.qs-title span{display:block;direction:ltr;letter-spacing:.28em;font-size:10.5px;opacity:.85;text-transform:uppercase;margin-top:2px}
.qs-accent{height:5px;background:linear-gradient(to left,var(--a) 0 28%,var(--b) 28% 100%)}
.qs-body{padding:20px 28px 0;display:flex;flex-direction:column;gap:16px}
.qs-meta{display:grid;grid-template-columns:1.3fr 1fr;gap:14px}
.qs-box{border:1px solid var(--line);border-inline-start:4px solid var(--a);border-radius:8px;padding:10px 14px;display:flex;flex-direction:column;gap:1px}
.qs-box small{color:var(--mut);font-size:11px;font-weight:600}
.qs-box b{font-family:"Cairo",sans-serif;font-size:17px;font-weight:700}
.qs-box span{color:var(--mut);font-size:12px}
.qs-info{margin:0;display:grid;grid-template-columns:auto 1fr;gap:3px 14px;background:#F2F6FC;border-radius:8px;padding:10px 14px;align-content:center}
.qs-info dt{color:var(--mut);font-size:11.5px}
.qs-info dd{margin:0;font-weight:600;text-align:end;font-variant-numeric:tabular-nums}
.qs-tbl{width:100%;border-collapse:collapse;font-size:12.5px}
.qs-tbl thead{display:table-header-group}
.qs-tbl th{background:var(--b);color:#fff;font-weight:600;padding:8px 10px;text-align:start;font-size:11.5px;white-space:nowrap;border:0}
.qs-tbl th.qs-hl{background:var(--a);color:#fff}
.qs-tbl td{padding:7px 10px;border-bottom:1px solid var(--line);background:#fff}
.qs-tbl tbody tr.r:nth-child(even) td{background:#F7F9FD}
.qs-tbl .n{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.qs-tbl td.qs-hl{background:#FFF4E8!important;color:#8A4A06;font-weight:700}
.qs-tbl tr{break-inside:avoid}
.qs-grp td{background:#E6EEFB!important;color:var(--bd);font-weight:700;font-family:"Cairo",sans-serif;padding:5px 10px}
.qs-code{direction:ltr;unicode-bidi:isolate;color:var(--mut);font-family:ui-monospace,Menlo,monospace;font-size:11px}
.qs-num{color:var(--mut);font-size:11px;width:28px}
.qs-tot{align-self:flex-end;min-width:270px;border:1px solid var(--line);border-radius:8px;overflow:hidden;break-inside:avoid}
.qs-tot div{display:flex;justify-content:space-between;gap:24px;padding:6px 14px;font-variant-numeric:tabular-nums}
.qs-tot div+div{border-top:1px solid var(--line)}
.qs-tot .net{background:var(--b);color:#fff;font-family:"Cairo",sans-serif;font-size:16px;font-weight:800;border:0}
.qs-bottom{display:grid;grid-template-columns:1.5fr 1fr;gap:20px;break-inside:avoid;margin-top:2px}
.qs-terms h4{margin:0 0 4px;font-family:"Cairo",sans-serif;font-size:13px;color:var(--bd)}
.qs-terms ul{margin:0;padding-inline-start:18px;color:var(--mut);font-size:11.5px}
.qs-sign{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:end}
.qs-sign div{min-height:78px;border-bottom:1px dashed #9AA6BE;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2px}
.qs-sign span{transform:translateY(20px);color:var(--mut);font-size:11px}
.qs-thanks{text-align:center;color:var(--bd);font-family:"Cairo",sans-serif;font-weight:700;font-size:13px;margin-top:20px}
.qs-foot{margin-top:12px;background:var(--bd);color:#fff;padding:10px 28px;font-size:11.5px;display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:space-between;border-top:3px solid var(--a)}
.qs-foot b{font-family:"Cairo",sans-serif}
.qs-foot span{direction:rtl}
@media screen and (max-width:600px){.qs-meta,.qs-bottom{grid-template-columns:1fr}.qs-band{padding:16px}.qs-logo{height:42px}.qs-body{padding:14px 14px 0}.qs-title h1{font-size:22px}.qs-foot{padding:10px 14px}.qs-tbl{font-size:11.5px}.qs-tbl td,.qs-tbl th{padding:6px}.qs-tot{min-width:0;width:100%}}
@page{size:A4;margin:8mm}
@media print{.qs{max-width:none}}
`;

/** The faceted navy backdrop on the statement's header, drawn the way the prototype draws it. */
function facetsURL(): string {
  if (typeof document === 'undefined') return '';
  try {
    const W = 800;
    const H = 170;
    const cv = document.createElement('canvas');
    cv.width = W * 2;
    cv.height = H * 2;
    const g = cv.getContext('2d');
    if (!g) return '';
    g.setTransform(2, 0, 0, 2, 0, 0);
    let s = 20261112;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const cell = Math.max(70, Math.min(140, W / 11));
    const cols = Math.ceil(W / cell) + 3;
    const rows = Math.ceil(H / cell) + 3;
    const P: { x: number; y: number; z: number }[][] = [];
    for (let j = 0; j < rows; j++) {
      P[j] = [];
      for (let i = 0; i < cols; i++) {
        P[j][i] = { x: (i - 1) * cell + (rnd() - 0.5) * cell * 0.9, y: (j - 1) * cell + (rnd() - 0.5) * cell * 0.9, z: rnd() * cell * 1.1 };
      }
    }
    const Lx = -0.5;
    const Ly = -0.55;
    const Lz = 0.67;
    const dark = [11, 30, 84];
    const light = [74, 134, 222];
    const tri = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, c: { x: number; y: number; z: number }) => {
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const uz = b.z - a.z;
      const vx = c.x - a.x;
      const vy = c.y - a.y;
      const vz = c.z - a.z;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const m = Math.hypot(nx, ny, nz) || 1;
      nx /= m;
      ny /= m;
      nz /= m;
      if (nz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      let t = nx * Lx + ny * Ly + nz * Lz;
      t = Math.max(0, Math.min(1, (t - 0.25) / 0.75));
      const cy = (a.y + b.y + c.y) / 3 / H;
      const cx = (a.x + b.x + c.x) / 3 / W;
      t = Math.max(0, Math.min(1, t * 0.85 + (1 - cy) * 0.12 + (1 - cx) * 0.06));
      const col = `rgb(${dark.map((d, k) => Math.round(d + (light[k] - d) * t)).join(',')})`;
      g.fillStyle = col;
      g.strokeStyle = col;
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(c.x, c.y);
      g.closePath();
      g.fill();
      g.stroke();
    };
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = P[j][i];
        const b = P[j][i + 1];
        const c = P[j + 1][i];
        const d = P[j + 1][i + 1];
        if ((i + j) % 2) {
          tri(a, b, d);
          tri(a, d, c);
        } else {
          tri(a, b, c);
          tri(b, d, c);
        }
      }
    }
    return cv.toDataURL('image/jpeg', 0.85);
  } catch {
    return '';
  }
}

export function quoteTotals(q: SheetQuote) {
  let cartons = 0;
  let pcs = 0;
  let sub = 0;
  for (const l of q.lines ?? []) {
    const c = Number(l.cartons) || 0;
    cartons += c;
    pcs += c * (Number(l.perCarton) || 1);
    sub += c * (Number(l.perCarton) || 1) * (Number(l.price) || 0);
  }
  sub = Math.round(sub * 100) / 100;
  const disc = Number(q.discount) || 0;
  return { cartons, pcs, sub, disc, net: Math.round((sub - disc) * 100) / 100 };
}

/** The statement itself, laid out as the prototype's quoteSheet(). */
export function quoteSheet(q: SheetQuote, C: SheetCompany, logo = '/assets/logo-white.png'): string {
  const bg = facetsURL();
  const hasQty = (q.lines ?? []).some((l) => Number(l.cartons) > 0);
  const cols = hasQty ? 8 : 6;
  const used = Object.keys(GROUPS).filter((g) => q.lines.some((l) => (l.group || 'other') === g));
  let n = 0;
  const rows = used
    .map((g) => {
      const ls = q.lines.filter((l) => (l.group || 'other') === g);
      return (
        (used.length > 1 ? `<tr class="qs-grp"><td colspan="${cols}">${GROUPS[g]}</td></tr>` : '') +
        ls
          .map((l) => {
            const pc = Number(l.perCarton) || 1;
            const ctnP = (Number(l.price) || 0) * pc;
            return `<tr class="r"><td class="qs-num">${++n}</td><td><span class="qs-code">${esc(l.code)}</span></td><td>${esc(l.name)}</td><td class="n">${fmt0(pc)}</td><td class="n">${fmt(l.price)}</td><td class="n qs-hl">${fmt(ctnP)}</td>${
              hasQty
                ? `<td class="n">${Number(l.cartons) ? fmt0(l.cartons) : '—'}</td><td class="n">${Number(l.cartons) ? fmt(ctnP * Number(l.cartons)) : '—'}</td>`
                : ''
            }</tr>`;
          })
          .join('')
      );
    })
    .join('');
  const t = quoteTotals(q);
  const terms = [
    'الأسعار بالجنيه المصري، وسعر الكرتونة = سعر القطعة × عدد القطع في الكرتونة.',
    q.valid ? `الأسعار سارية حتى ${dmy(addDays(q.date, q.valid))} وقابلة للتعديل بعد كده.` : '',
    ...String(C.terms || '').split('\n').map((s) => s.trim()),
    q.note || '',
  ].filter(Boolean);
  const cu = q.customer || {};
  return `<article class="qs">
  <header class="qs-band"${bg ? ` style="background-image:url(${bg})"` : ''}>
    <img class="qs-logo" src="${esc(logo)}" alt="تارجت">
    <div class="qs-title"><h1>بيان أسعار</h1><span>Price List</span></div>
  </header>
  <div class="qs-accent"></div>
  <div class="qs-body">
    <section class="qs-meta">
      <div class="qs-box"><small>مقدَّم إلى السادة</small><b>${esc(cu.name || '………………………')}</b>${cu.phone ? `<span>موبايل: <span class="qs-code" style="font-size:12px">${esc(cu.phone)}</span></span>` : ''}${cu.area ? `<span>${esc(cu.area)}</span>` : ''}</div>
      <dl class="qs-info"><dt>رقم البيان</dt><dd><span class="qs-code" style="color:inherit;font-size:12px">${esc(q.no)}</span></dd><dt>التاريخ</dt><dd>${dmy(q.date)}</dd>${q.valid ? `<dt>سارٍ حتى</dt><dd>${dmy(addDays(q.date, q.valid))}</dd>` : ''}<dt>عدد الأصناف</dt><dd>${fmt0(q.lines.length)}</dd></dl>
    </section>
    <table class="qs-tbl"><thead><tr><th>م</th><th>الكود</th><th>الصنف</th><th class="n">قطع بالكرتونة</th><th class="n">سعر القطعة</th><th class="n qs-hl">سعر الكرتونة</th>${hasQty ? `<th class="n">الكمية (كرتونة)</th><th class="n">الإجمالي</th>` : ''}</tr></thead><tbody>${rows}</tbody></table>
    ${hasQty ? `<div class="qs-tot"><div><span>عدد الكراتين</span><b>${fmt0(t.cartons)} كرتونة · ${fmt0(t.pcs)} قطعة</b></div><div><span>الإجمالي</span><b>${money(t.sub)}</b></div>${t.disc ? `<div><span>خصم</span><b>− ${money(t.disc)}</b></div>` : ''}<div class="net"><span>الصافي</span><span>${money(t.net)}</span></div></div>` : ''}
    <section class="qs-bottom">
      <div class="qs-terms"><h4>شروط وملاحظات</h4><ul>${terms.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="qs-sign"><div><span>التوقيع</span></div><div><span>ختم الشركة</span></div></div>
    </section>
    <div class="qs-thanks">شكراً لثقتكم في تارجت</div>
  </div>
  <footer class="qs-foot"><b>${esc(C.legal_name || 'تارجت للأدوات الكهربائية')}</b>${C.phone ? `<span>تليفون: <span class="qs-code" style="color:#fff;font-size:11.5px">${esc(C.phone)}</span></span>` : ''}${C.address ? `<span>${esc(C.address)}</span>` : ''}</footer>
</article>`;
}

/** A whole printable document, so the preview can live in an iframe and print itself. */
export function quoteDoc(q: SheetQuote, C: SheetCompany, logo = '/assets/logo-white.png'): string {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>بيان أسعار ${esc(q.no)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap"><style>body{margin:0;background:#E9EDF3;padding:20px 8px}@media print{body{background:#fff;padding:0}}${QS_CSS}</style></head><body>${quoteSheet(q, C, logo)}</body></html>`;
}
