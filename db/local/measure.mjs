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
const server = spawn('npx', ['next', 'dev', '-p', '3114'], { stdio: 'ignore' });
const base = 'http://127.0.0.1:3114';
for (let i = 0; i < 60; i++) { try { const r = await fetch(base + '/login'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
await ctx.addCookies([{ name: 'tg_local', value: jwt, domain: '127.0.0.1', path: '/' }]);
const page = await ctx.newPage();
await page.goto(base + '/sales', { waitUntil: 'networkidle' });
const boxes = await page.evaluate(() => {
  const out = [];
  const push = (sel) => { const el = document.querySelector(sel); if (el) { const r = el.getBoundingClientRect(); out.push([sel, Math.round(r.top), Math.round(r.height)]); } };
  ['.app', '.side', '.brand', '.nav', '.main', '.main-in', '.page-head', '.tbl-wrap', 'table'].forEach(push);
  const side = document.querySelector('.side');
  for (const child of Array.from(side.children)) {
    const r = child.getBoundingClientRect();
    const cs = getComputedStyle(child);
    out.push([child.tagName + '.' + child.className, Math.round(r.top), Math.round(r.height), cs.display]);
  }
  for (const child of Array.from(document.querySelector('.app').children)) {
    const r = child.getBoundingClientRect();
    out.push(['APP>' + child.tagName + '.' + child.className, Math.round(r.top), Math.round(r.height), getComputedStyle(child).position]);
  }
  const cv = side.querySelector('canvas');
  if (cv) { const r = cv.getBoundingClientRect(); const cs = getComputedStyle(cv); out.push(['canvas', Math.round(r.top), Math.round(r.height), cs.position, cs.width, cs.height]); }
  return out;
});
console.log(JSON.stringify(boxes));
await browser.close();
server.kill();
