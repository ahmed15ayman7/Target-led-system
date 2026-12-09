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
const owner = createClient('http://127.0.0.1:3001', anon, {
  auth: { persistSession: false },
  global: { headers: { Authorization: 'Bearer ' + mint('+201000000001', await uid('+201000000001')) },
            fetch: wrap(mint('+201000000001', await uid('+201000000001'))) },
});

const inv = (await pg.query("select id, party_id, no from invoices where no='F-0001'")).rows[0];
const lines = (await pg.query(
  "select product_id, name, cartons, qty, price, total from invoice_lines where invoice_id=$1 order by ctid", [inv.id])).rows;

// mark one line as partly received: 400 of 500 pieces on the first line
await pg.query("update invoice_lines set received_qty = 400 where invoice_id=$1 and ctid = (select min(ctid) from invoice_lines where invoice_id=$1)", [inv.id]);
await pg.query('update invoices set received_confirmed = true where id=$1', [inv.id]);

const payload = (ls) => ({
  id: inv.id,
  type: 'factory',
  party_id: inv.party_id,
  date: '2026-11-10',
  note: 'فاتورة مصنعيات · المهندس علاء',
  lines: ls.map((l) => ({
    product_id: l.product_id, name: l.name, cartons: Number(l.cartons),
    qty: Number(l.qty), price: Number(l.price), total: Number(l.total),
  })),
});

const stockOf = async (pid) => (await pg.query(
  "select coalesce(sum(qty),0) q from v_product_moves where product_id=$1", [pid])).rows[0].q;

const first = lines[0];
console.log('line 1', first.name, 'qty', first.qty, 'received 400');
console.log('stock before', await stockOf(first.product_id));

// 1. edit a price on a different line, everything else identical
const edited = payload(lines);
edited.lines[5].price = Number(edited.lines[5].price) + 1;
let r = await owner.rpc('save_purchase_invoice', { p: edited });
console.log('edit (price on another line) ->', r.error ? 'ERR ' + r.error.message : 'ok');
console.log('received_qty after edit:', (await pg.query(
  'select received_qty, qty from invoice_lines where invoice_id=$1 and ctid=(select min(ctid) from invoice_lines where invoice_id=$1)', [inv.id])).rows[0]);
console.log('stock after', await stockOf(first.product_id));

// 2. remove the received line entirely
const missing = payload(lines).lines.slice(1);
r = await owner.rpc('save_purchase_invoice', { p: { ...payload(lines), lines: missing } });
console.log('remove a received line ->', r.error ? 'REFUSED: ' + r.error.message.slice(0, 120) : 'ACCEPTED (bad)');

// 3. remove a line that was never received
const plain = payload(lines).lines.filter((l) => l.product_id !== lines[5].product_id);
r = await owner.rpc('save_purchase_invoice', { p: { ...payload(lines), lines: plain } });
console.log('remove an unreceived line ->', r.error ? 'REFUSED: ' + r.error.message.slice(0, 80) : 'ok');
console.log('lines now', (await pg.query('select count(*) from invoice_lines where invoice_id=$1', [inv.id])).rows[0].count);
console.log('received line still 400:', (await pg.query(
  'select received_qty from invoice_lines where invoice_id=$1 and product_id=$2', [inv.id, first.product_id])).rows[0]);

await pg.end();
