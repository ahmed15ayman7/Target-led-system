// What a driver can actually see. Prints the nav, the home quick actions, the
// day-close van selection, and where the office screens send him.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mint } from './jwt.mjs';
const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { chromium } = require('playwright');

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();
const row = (await pg.query("select id from auth.users where phone='+201000000004'")).rows[0];
await pg.end();
const jwt = mint('+201000000004', row.id);

const server = spawn('npx', ['next', 'dev', '-p', '3116'], { stdio: 'ignore' });
const base = 'http://127.0.0.1:3116';
for (let i = 0; i < 60; i++) { try { const r = await fetch(base + '/login'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
await ctx.addCookies([{ name: 'tg_local', value: jwt, domain: '127.0.0.1', path: '/' }]);
const page = await ctx.newPage();

await page.goto(base + '/home', { waitUntil: 'networkidle' });
const nav = await page.$$eval('.nav a', (as) => as.map((a) => a.textContent.trim()));
const actions = await page.$$eval('.page-head .actions a, .page-head .actions button', (as) => as.map((a) => a.textContent.trim()));
console.log('NAV:', JSON.stringify(nav));
console.log('HOME ACTIONS:', JSON.stringify(actions));

await page.goto(base + '/vans', { waitUntil: 'networkidle' });
const sel = await page.$$eval('select', (ss) => ss.map((s) => ({ value: s.value, options: s.options.length })));
console.log('VANS SELECTS:', JSON.stringify(sel));
const hasLoadForm = await page.$$eval('h3', (hs) => hs.map((h) => h.textContent.trim()));
console.log('VANS CARDS:', JSON.stringify(hasLoadForm));

for (const path of ['/products', '/stock', '/suppliers', '/credit', '/users']) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  console.log(path, '->', new URL(page.url()).pathname);
}

await browser.close();
server.kill();
