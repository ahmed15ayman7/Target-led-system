import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { mint } from './jwt.mjs';
import { Client } from 'pg';

const SECRET = 'target-local-dev-jwt-secret-not-for-production';
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const h = enc({ alg: 'HS256', typ: 'JWT' });
const p = enc({ role: 'anon', iss: 'target-local', iat: 1700000000, exp: 2000000000 });
const anon = h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url');

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();
const uid = async (phone) => (await pg.query('select id from auth.users where phone=$1', [phone])).rows[0].id;
const wrap = (t) => (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + t);
  return fetch(input, { ...init, headers });
};
const client = (phone, id) => {
  const jwt = mint(phone, id);
  return createClient('http://127.0.0.1:3001', anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: 'Bearer ' + jwt }, fetch: wrap(jwt) },
  });
};
const owner = client('+201000000001', await uid('+201000000001'));
const driver = client('+201000000004', await uid('+201000000004'));
const van = (await pg.query('select id, name from vans order by created_at limit 1')).rows[0];
const product = (await pg.query("select id, name from products where code='p01'")).rows[0];
const q = async (v) => Number((await pg.query('select coalesce(sum(qty),0) q from v_product_stock where product_id=$1 and van_id=$2', [product.id, v])).rows[0].q);

const before = await q(van.id);
const tr = await owner.rpc('save_transfer', {
  p: { date: '2026-12-08', from_van_id: null, to_van_id: van.id, note: 'تحميل من المخزن', lines: [{ product_id: product.id, name: product.name, qty: 40 }] },
});
console.log('transfer:', tr.error ? 'ERROR ' + tr.error.message : 'ok');
console.log(`van stock ${before} -> ${await q(van.id)} (+40 expected)`);

const day = await owner.rpc('save_van_day', {
  p: { van_id: van.id, date: '2026-12-08', odo_start: 1000, odo_end: 1120, cash_handed: 500, note: 'تقفيل' },
});
console.log('van day:', day.error ? 'ERROR ' + day.error.message : 'ok');
const row = (await pg.query('select odo_start, odo_end, cash_handed from van_days where van_id=$1 and date=$2', [van.id, '2026-12-08'])).rows[0];
console.log('saved day:', JSON.stringify(row));

const drv = await driver.rpc('save_transfer', { p: { to_van_id: van.id, lines: [] } });
console.log('driver transfer (should be refused):', drv.error ? 'refused - ' + drv.error.message.slice(0, 60) : 'ALLOWED (bad)');
await pg.end();
