// Can a driver record a sale that is not from his own van?
// Three attempts through the real RPC: no place, someone else's van, his own van.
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
const driverId = await uid('+201000000004');
const driver = client('+201000000004', driverId);
let mine = (await pg.query('select van_id from profiles where id=$1', [driverId])).rows[0].van_id;
if (!mine) {
  mine = (await pg.query('select id from vans order by created_at limit 1')).rows[0].id;
  await pg.query('update profiles set van_id=$1 where id=$2', [mine, driverId]);
  console.log('(assigned the driver the first van for this test)');
}
let otherRow = (await pg.query('select id from vans where id <> $1 limit 1', [mine])).rows[0];
if (!otherRow) {
  otherRow = (await pg.query("insert into vans (name, driver_name) values ('عربية تانية للاختبار','اختبار') returning id")).rows[0];
}
const other = otherRow.id;
let customerRow = (await pg.query("select id from parties where type='customer' limit 1")).rows[0];
if (!customerRow) {
  customerRow = (await pg.query("insert into parties (name, type, credit_allowed, opening_balance) values ('عميل اختبار','customer',false,0) returning id")).rows[0];
}
const customer = customerRow.id;
const product = (await pg.query("select id, name from products where code='p01'")).rows[0];
console.log('driver van', mine, '| other van', other);

const sale = (van) => ({
  party_id: customer,
  van_id: van,
  pay_type: 'cash',
  date: new Date().toISOString().slice(0, 10),
  lines: [{ product_id: product.id, name: product.name, cartons: 1, qty: 10, price: 100, total: 1000 }],
  paid: 1000,
  method: 'كاش',
});

const trySale = async (label, van) => {
  const { data, error } = await driver.rpc('save_sale_invoice', { p: sale(van) });
  console.log(label, '->', error ? 'REFUSED: ' + error.message : 'ACCEPTED ' + data);
};

await trySale('no place (main)', null);
await trySale('another van', other);
await trySale('his own van', mine);
await pg.end();
