// Screenshots the running app with a real session, so the UI can be checked
// visually. Starts `next start` itself and stops it when done.
// Usage: node db/local/shots.mjs [phone] [route ...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { mint } from './jwt.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { chromium } = require('playwright');

const PORT = process.env.SHOT_PORT || '3100';
const BASE = `http://127.0.0.1:${PORT}`;
const PHONE = process.argv[2] || '+201000000001';
const ROUTES = process.argv.slice(3);
const OUT = '.shots';

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();
const row = (await pg.query('select id from auth.users where phone = $1', [PHONE])).rows[0];
await pg.end();
if (!row) throw new Error('no dev user ' + PHONE);
const jwt = mint(PHONE, row.id);

fs.mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['next', 'dev', '-p', PORT], { stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => process.stderr.write('[next] ' + d));

async function ready() {
  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch(BASE + '/login');
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('server did not start');
}

try {
  await ready();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
  });
  await ctx.addCookies([{ name: 'tg_local', value: jwt, domain: '127.0.0.1', path: '/' }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  const list = ROUTES.length ? ROUTES : ['/home', '/sales', '/day', '/stock', '/customers', '/credit', '/expenses', '/products', '/suppliers', '/vans', '/orders', '/quote', '/users', '/store'];
  for (const route of list) {
    const name = route.replace(/^\//, '').replace(/[/?=&]/g, '_') || 'root';
    const res = await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(2500);
    const file = `${OUT}/${name}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log(`${route} -> ${res?.status()} ${file}`);
  }
  // phone width for the driver's screens
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
  });
  await mobile.addCookies([{ name: 'tg_local', value: jwt, domain: '127.0.0.1', path: '/' }]);
  const mpage = await mobile.newPage();
  for (const route of ['/home', '/sales', '/vans']) {
    await mpage.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
    await mpage.waitForTimeout(1800);
    const file = `${OUT}/mobile_${route.replace(/^\//, '')}.png`;
    await mpage.screenshot({ path: file, fullPage: true });
    console.log(`mobile ${route} -> ${file}`);
  }
  if (errors.length) console.log('PAGE ERRORS:\n' + [...new Set(errors)].slice(0, 12).join('\n'));
  await browser.close();
} finally {
  server.kill('SIGTERM');
}
