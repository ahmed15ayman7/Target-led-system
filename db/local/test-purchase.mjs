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
const owner = (await pg.query("select id from auth.users where phone='+201000000001'")).rows[0];
const jwt = mint('+201000000001', owner.id);
const factory = (await pg.query("select id from parties where type='factory' limit 1")).rows[0];
const p06 = (await pg.query("select id, code, name, factory_price, box_id, carton_id from products where code='p06'")).rows[0];
const box = (await pg.query("select id, code, name, price from packaging where kind='box' limit 1")).rows[0];
const before = (await pg.query("select coalesce(sum(qty),0) q from v_product_stock where product_id=$1 and van_id is null", [p06.id])).rows[0].q;
const beforeBox = (await pg.query("select coalesce(sum(qty),0) q from v_packaging_stock where packaging_id=$1", [box.id])).rows[0].q;

const wrap = (t) => (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + t);
  return fetch(input, { ...init, headers });
};
const db = createClient('http://127.0.0.1:3001', anon, {
  auth: { persistSession: false },
  global: { headers: { Authorization: 'Bearer ' + jwt }, fetch: wrap(jwt) },
});

// exactly what components/PurchaseEditor.tsx builds
const payload = {
  type: 'factory',
  party_id: factory.id,
  date: '2026-12-08',
  note: 'اختبار شاشة المصنع',
  lines: [
    { product_id: p06.id, packaging_id: null, name: p06.name, cartons: 2, qty: 100, price: Number(p06.factory_price), total: 100 * Number(p06.factory_price) },
  ],
};
const res = await db.rpc('save_purchase_invoice', { p: payload });
console.log('save:', res.error ? 'ERROR ' + res.error.message : 'id ' + res.data);

const inv = (await pg.query('select no, type, received_confirmed from invoices where id=$1', [res.data])).rows[0];
const lines = (await pg.query('select count(*) c from invoice_lines where invoice_id=$1', [res.data])).rows[0].c;
const after = (await pg.query("select coalesce(sum(qty),0) q from v_product_stock where product_id=$1 and van_id is null", [p06.id])).rows[0].q;
const afterBox = (await pg.query("select coalesce(sum(qty),0) q from v_packaging_stock where packaging_id=$1", [box.id])).rows[0].q;
console.log('invoice:', inv.no, inv.type, 'received:', inv.received_confirmed, 'lines:', lines);
console.log(`p06 stock ${before} -> ${after} (+100 expected)`);
console.log(`box stock ${beforeBox} -> ${afterBox} (2 cartons of 50 = -100 expected)`);
await pg.end();
