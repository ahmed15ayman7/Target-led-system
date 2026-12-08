// Driver opens a new sale: what places does the picker offer?
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mint } from './jwt.mjs';
const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { chromium } = require('playwright');

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();
const drv = (await pg.query("select id, van_id from profiles where role='driver' limit 1")).rows[0];
const own = (await pg.query('select id, name from vans order by created_at limit 1')).rows[0];
if (!drv.van_id) await pg.query('update profiles set van_id=$1 where id=$2', [own.id, drv.id]);
const owner = (await pg.query("select id from profiles where role='owner' limit 1")).rows[0];
await pg.end();

const server = spawn('npx', ['next', 'dev', '-p', '3117'], { stdio: 'ignore' });
const base = 'http://127.0.0.1:3117';
for (let i = 0; i < 80; i++) { try { const r = await fetch(base + '/login'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

for (const who of [{ label: 'driver', id: drv.id }, { label: 'owner', id: owner.id }]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
  await ctx.addCookies([{ name: 'tg_local', value: mint('+20100000000' + (who.label === 'driver' ? '4' : '1'), who.id), domain: '127.0.0.1', path: '/' }]);
  const page = await ctx.newPage();
  await page.goto(base + '/sales', { waitUntil: 'networkidle' });
  console.log(who.label, 'URL', new URL(page.url()).pathname, 'buttons', JSON.stringify(await page.$$eval('button, .actions a', (bs) => bs.map((b) => b.textContent.trim()).slice(0, 12))));
  const btn = page.locator('button:has-text("فاتورة جديدة"), a:has-text("فاتورة جديدة")').first();
  if (await btn.count()) await btn.click();
  await page.waitForTimeout(1200);
  const sels = await page.$$eval('select', (ss) => ss.map((s) => ({ value: s.value, opts: [...s.options].map((o) => o.textContent.trim()) })));
  const place = sels.find((s) => s.opts.some((o) => o.includes('المخزن') || o.includes('عربية'))) || sels[0];
  console.log(who.label, 'PLACE PICKER:', JSON.stringify(place));
  await ctx.close();
}
await browser.close();
server.kill('SIGTERM');
process.exit(0);
