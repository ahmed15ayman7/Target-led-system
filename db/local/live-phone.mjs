// Opens a session for HIS account without touching his password: a magic-link token
// is generated with the service role and verified server-side, then the resulting
// session is set as the app's auth cookie in the browser.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/home/sandbox/target/package.json');
const { chromium } = require('playwright');

const REF = 'kudxbqjspsyalbxrvehv';
const BASE = `https://${REF}.supabase.co`;
const KEY = fs.readFileSync('/home/sandbox/.vault/supabase-secret-key-kudxbqjspsyalbxrvehv-534502/password', 'utf8').trim();
const EMAIL = '201284959694@target.local';

const linkRes = await fetch(`${BASE}/auth/v1/admin/generate_link`, {
  method: 'POST',
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify({ type: 'magiclink', email: EMAIL }),
});
const link = await linkRes.json();
if (!linkRes.ok) { console.log('generate_link failed', linkRes.status, JSON.stringify(link).slice(0, 200)); process.exit(1); }

const verRes = await fetch(`${BASE}/auth/v1/verify`, {
  method: 'POST',
  headers: { apikey: KEY, 'content-type': 'application/json' },
  body: JSON.stringify({ type: 'magiclink', token_hash: link.hashed_token }),
});
const session = await verRes.json();
if (!verRes.ok) { console.log('verify failed', verRes.status, JSON.stringify(session).slice(0, 200)); process.exit(1); }
console.log('session for', session.user?.email, 'role-ok:', Boolean(session.access_token));

const value = 'base64-' + Buffer.from(JSON.stringify({
  access_token: session.access_token,
  token_type: 'bearer',
  expires_in: session.expires_in,
  expires_at: session.expires_at,
  refresh_token: session.refresh_token,
  user: session.user,
})).toString('base64url');


const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
await ctx.addCookies([{ name: `sb-${REF}-auth-token`, value, domain: 'target-led-system.vercel.app', path: '/' }]);
const p = await ctx.newPage();
for (const [path, name] of [['/stock','stock'], ['/credit','credit'], ['/suppliers','suppliers'], ['/quote','quote'], ['/users','users'], ['/day','day']]) {
  const res = await p.goto('https://target-led-system.vercel.app' + path, { waitUntil: 'networkidle', timeout: 45000 });
  const info = await p.evaluate(() => {
    const t = document.querySelector('.tbl-wrap table');
    const card = document.querySelector('.tbl-wrap.cards tbody tr');
    return {
      cards: !!document.querySelector('.tbl-wrap.cards'),
      tables: document.querySelectorAll('.tbl-wrap table').length,
      overflow: t ? t.scrollWidth - t.clientWidth : null,
      labels: card ? [...card.querySelectorAll('td')].map((td) => td.getAttribute('data-label') || '') : [],
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  console.log(name, res.status(), JSON.stringify(info));
  const box = p.locator('.tbl-wrap').first();
  if (await box.count()) await box.screenshot({ path: `/home/sandbox/target/.shots/live390_${name}.png`, timeout: 45000, animations: 'disabled' });
}
await b.close();
