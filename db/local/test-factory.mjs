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
const uid = async (ph) => (await pg.query('select id from auth.users where phone=$1', [ph])).rows[0].id;
const wrap = (t) => (input, init) => {
  const hd = new Headers(init?.headers);
  hd.set('Authorization', 'Bearer ' + t);
  return fetch(input, { ...init, headers: hd });
};
const client = (ph, id) => {
  const jwt = mint(ph, id);
  return createClient('http://127.0.0.1:3001', anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: 'Bearer ' + jwt }, fetch: wrap(jwt) },
  });
};
const owner = client('+201000000001', await uid('+201000000001'));
const drv = client('+201000000004', await uid('+201000000004'));

const before = (await pg.query("select factory_price, wholesale_price from products where id='p01'")).rows[0];
console.log('p01 before', before);

let r = await owner.rpc('set_factory_price', { p: { product_id: 'p01', price: 13 } });
console.log('owner factory 13 ->', r.error ? 'ERR ' + r.error.message : 'ok');
console.log('p01 now', (await pg.query("select factory_price from products where id='p01'")).rows[0]);
console.log('view', (await pg.query("select round(unit_cost,2) cost, round(profit_piece,2) profit, profit_pct from v_product_cost where product_id='p01'")).rows[0]);

r = await owner.rpc('set_factory_price', { p: { product_id: 'p01', price: -1 } });
console.log('negative ->', r.error ? 'REFUSED: ' + r.error.message : 'ACCEPTED (bad)');
r = await drv.rpc('set_factory_price', { p: { product_id: 'p01', price: 5 } });
console.log('driver ->', r.error ? 'REFUSED: ' + r.error.message : 'ACCEPTED (bad)');

r = await owner.rpc('set_factory_price', { p: { product_id: 'p01', price: before.factory_price } });
console.log('restored ->', r.error ? 'ERR' : 'ok', (await pg.query("select factory_price from products where id='p01'")).rows[0]);
await pg.end();
