// Local demo data for screenshots and manual testing. NOT the seed: the seed
// carries the real documents, this file only fills the local dev database with
// the prototype's example customers so the screens have something to show.
// Run after db/local/rebuild.sh.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { mint } from './jwt.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const API = 'http://127.0.0.1:3011';
const SECRET = 'target-local-dev-jwt-secret-not-for-production';
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ANON = (() => {
  const h = enc({ alg: 'HS256', typ: 'JWT' });
  const p = enc({ role: 'anon', iss: 'target-local', iat: 1700000000, exp: 2000000000 });
  return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url');
})();

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();
const ownerId = (await pg.query("select id from auth.users where phone = '+201000000001'")).rows[0].id;
const van = (await pg.query('select id from vans order by created_at limit 1')).rows[0];
const today = new Date().toISOString().slice(0, 10);
const jwt = mint('+201000000001', ownerId);

async function rest(path, init = {}) {
  const res = await fetch(`${API}/${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON,
      Authorization: `Bearer ${jwt}`,
      Prefer: 'return=representation',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(path + ' -> ' + res.status + ' ' + text);
  return text ? JSON.parse(text) : null;
}

async function rpc(fn, body) {
  return rest('rpc/' + fn, { method: 'POST', body: JSON.stringify({ p: body }) });
}

const customers = [
  { type: 'customer', name: 'عميل تجريبي 1', shop: 'محل النور للكهرباء', phone: '+201000000011', area: 'بنها', address: 'شارع تجريبي', credit_allowed: true, credit_limit: 20000, credit_days: 15 },
  { type: 'customer', name: 'عميل تجريبي 2', shop: 'الأمل للأدوات', phone: '+201000000012', area: 'طوخ', credit_allowed: false },
  { type: 'customer', name: 'عميل تجريبي 3', shop: 'كهرباء السلام', phone: '+201000000013', area: 'قليوب', credit_allowed: true, credit_limit: 10000, credit_days: 30, opening_balance: 1500 },
];
const parties = [];
for (const c of customers) {
  const existing = await rest(`parties?phone=eq.${encodeURIComponent(c.phone)}&select=id`);
  parties.push(existing?.length ? existing[0] : (await rest('parties', { method: 'POST', body: JSON.stringify(c) }))[0]);
}

// load the van
await rpc('save_transfer', {
  date: today,
  from_van_id: null,
  to_van_id: van.id,
  note: 'تحميل الصبح',
  lines: [
    { product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 6, qty: 300 },
    { product_id: 'p01', name: 'لمبة كاسة 7 وات أبيض', cartons: 2, qty: 200 },
  ],
});

// a credit sale from the main warehouse
await rpc('save_sale_invoice', {
  party_id: parties[0].id,
  date: today,
  pay_type: 'credit',
  paid: 0,
  lines: [{ product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 2, qty: 100, price: 21 }],
});

// a cash sale from the van, collected on the spot
await rpc('save_sale_invoice', {
  party_id: parties[1].id,
  date: today,
  van_id: van.id,
  pay_type: 'cash',
  paid: 1075,
  lines: [{ product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 1, qty: 50, price: 21.5 }],
});

await rest('expenses', {
  method: 'POST',
  body: JSON.stringify({ date: today, category: 'بنزين وسولار', amount: 300, van_id: van.id, note: 'تموين' }),
});

await rest('van_log', {
  method: 'POST',
  body: JSON.stringify({ van_id: van.id, date: today, time: '07:45', kind: 'خروج من المخزن', place: 'بنها' }),
});

console.log('demo data ready:', parties.length, 'customers');
await pg.end();
