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
const wh = client('+201000000003', await uid('+201000000003'));
const prod = (await pg.query("select id, name, wholesale_price, wholesale_price_confirmed from products where code='p02'")).rows[0];

const res = await owner.rpc('set_product_price', {
  p: { product_id: prod.id, price: 123.45, confirmed: true, source: 'owner-confirmed' },
});
console.log('set price:', res.error ? 'ERROR ' + res.error.message : 'ok');
const after = (await pg.query("select wholesale_price, wholesale_price_confirmed from products where id=$1", [prod.id])).rows[0];
console.log('cache:', JSON.stringify(after), 'was', prod.wholesale_price, prod.wholesale_price_confirmed);
const rows = (await pg.query('select count(*) c from product_prices where product_id=$1', [prod.id])).rows[0].c;
console.log('history rows for this product:', rows);

const denied = await wh.rpc('set_product_price', { p: { product_id: prod.id, price: 1, confirmed: true } });
console.log('warehouse attempt (should be refused):', denied.error ? 'refused - ' + denied.error.message.slice(0, 50) : 'ALLOWED (bad)');
await pg.end();
