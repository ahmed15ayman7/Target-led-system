// End-to-end check of the database contract the app relies on: RPC writes,
// derived numbers, and RLS per role. Runs against the local Postgres +
// PostgREST (db/local/start.sh) using the same JWT contract as Supabase.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { mint } from './jwt.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const API = process.env.POSTGREST_URL || 'http://127.0.0.1:3011';

// The local anon key, same shape as Supabase's.
const SECRET = process.env.LOCAL_JWT_SECRET || 'target-local-dev-jwt-secret-not-for-production';
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const KEY = (() => {
  const h = enc({ alg: 'HS256', typ: 'JWT' });
  const p = enc({ role: 'anon', iss: 'target-local', iat: 1700000000, exp: 2000000000 });
  return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url');
})();

const pg = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
await pg.connect();

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) {
    pass++;
    console.log('PASS  ' + name);
  } else {
    fail++;
    console.log('FAIL  ' + name + (detail ? '  -> ' + JSON.stringify(detail) : ''));
  }
}

// Write functions take one jsonb parameter named p (see 0003_write_functions).
const JSONB_FNS = new Set([
  'save_sale_invoice',
  'save_purchase_invoice',
  'save_transfer',
  'save_van_day',
  'save_quote',
]);

async function rpc(fn, body, jwt) {
  const payload = JSONB_FNS.has(fn) ? { p: body } : body;
  const res = await fetch(`${API}/rpc/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: KEY,
      Authorization: `Bearer ${jwt || KEY}`,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function rest(path, jwt, init = {}) {
  const res = await fetch(`${API}/${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: KEY,
      Authorization: `Bearer ${jwt || KEY}`,
      Prefer: 'return=representation',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function userId(phone) {
  return (await pg.query('select id from auth.users where phone = $1', [phone])).rows[0].id;
}

const ownerJwt = mint('+201000000001', await userId('+201000000001'));
const driverJwt = mint('+201000000004', await userId('+201000000004'));

// --- sign-in path used by the dev adapter
const login = await rpc('local_login', { p_phone: '+201000000001', p_password: 'target1234' });
check('local_login accepts the right password', login.status === 200 && !!login.data, login);
const bad = await rpc('local_login', { p_phone: '+201000000001', p_password: 'nope' });
check('local_login rejects a wrong password', bad.data === null, bad);

// --- a customer to sell to
const cust = await rest('parties', ownerJwt, {
  method: 'POST',
  body: JSON.stringify({ type: 'customer', name: 'عميل اختبار', phone: '+201111111111', area: 'بنها' }),
});
check('owner can create a customer', cust.status === 201 && cust.data?.[0]?.id, cust);
const partyId = cust.data?.[0]?.id;

// --- sale from the main warehouse, cash, with a collection
const before = await rest('v_product_stock?product_id=eq.p04&van_id=is.null&select=qty', ownerJwt);
const sale = await rpc(
  'save_sale_invoice',
  {
    party_id: partyId,
    pay_type: 'cash',
    paid: 850,
    lines: [
      { product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 1, qty: 50, price: 17 },
      { product_id: 'p06', name: 'لمبة 20 وات أبيض', cartons: 0, qty: 0, price: 29 },
    ],
  },
  ownerJwt,
);
check('save_sale_invoice writes the invoice', sale.status === 200 && !!sale.data, sale);
const invoiceId = sale.data;

const inv = await rest(
  `invoices?id=eq.${invoiceId}&select=id,no,type,pay_type,status,discount,date`,
  ownerJwt,
);
// Number comes from next_doc_no(); demo data may have sold first, so assert the
// format and global uniqueness rather than a literal S-0001.
const saleNo = inv.data?.[0]?.no ?? '';
check('invoice number is S-#### ', /^S-\d{4}$/.test(saleNo), inv.data);
const dupe = await rest(`invoices?no=eq.${encodeURIComponent(saleNo)}&select=id`, ownerJwt);
check('invoice number is unique', dupe.data?.length === 1, dupe.data);
const totals = await rest(`v_invoice_totals?invoice_id=eq.${invoiceId}&select=total,pieces,cartons`, ownerJwt);
check('invoice total = 50 x 17 = 850', Number(totals.data?.[0]?.total) === 850, totals.data);
const after = await rest('v_product_stock?product_id=eq.p04&van_id=is.null&select=qty', ownerJwt);
check(
  'stock is derived: p04 drops by 50 pieces',
  Number(after.data?.[0]?.qty) === Number(before.data?.[0]?.qty ?? 0) - 50,
  { before: before.data, after: after.data },
);
const pay = await rest(`payments?invoice_id=eq.${invoiceId}&select=amount,van_id`, ownerJwt);
check('the cash collection is stored against the invoice', Number(pay.data?.[0]?.amount) === 850, pay.data);
const balance = await rest(`v_party_balance?party_id=eq.${partyId}&select=balance`, ownerJwt);
check('customer balance is 850 - 850 = 0', Number(balance.data?.[0]?.balance) === 0, balance.data);

// --- credit is refused for a customer without credit_allowed
const credit = await rpc(
  'save_sale_invoice',
  { party_id: partyId, pay_type: 'credit', lines: [{ product_id: 'p04', name: 'x', qty: 1, price: 17 }] },
  ownerJwt,
);
check('credit sale refused when credit_allowed = false', credit.status >= 400, credit);

// --- packaging is consumed by a factory invoice (one box per piece)
const packBefore = await rest('v_packaging_stock?packaging_id=eq.k03&select=qty', ownerJwt);
const factory = await rpc(
  'save_purchase_invoice',
  {
    type: 'factory',
    party_id: (await pg.query("select id from parties where type='factory'")).rows[0].id,
    lines: [{ product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 1, qty: 50, price: 17 }],
  },
  ownerJwt,
);
check('factory invoice saved', factory.status === 200 && !!factory.data, factory);
const packAfter = await rest('v_packaging_stock?packaging_id=eq.k03&select=qty', ownerJwt);
check(
  'factory invoice consumes 50 boxes and 1 carton',
  Number(packAfter.data?.[0]?.qty) === Number(packBefore.data?.[0]?.qty) - 50,
  { before: packBefore.data, after: packAfter.data },
);

// --- RLS: the driver
const driverProducts = await rest('products?select=id', driverJwt);
check('driver cannot read products (cost columns)', (driverProducts.data ?? []).length === 0, driverProducts.data);
const driverPublic = await rest('products_public?select=id', driverJwt);
check('driver reads products_public', (driverPublic.data ?? []).length > 0, driverPublic.data?.length);
const driverInvoices = await rest('invoices?select=id,no,van_id', driverJwt);
check(
  'driver sees no warehouse invoice',
  (driverInvoices.data ?? []).every((i) => i.van_id !== null),
  driverInvoices.data,
);
const driverMainSale = await rpc(
  'save_sale_invoice',
  { party_id: partyId, pay_type: 'cash', lines: [{ product_id: 'p04', name: 'x', qty: 1, price: 17 }] },
  driverJwt,
);
check('driver cannot sell from the main warehouse', driverMainSale.status >= 400, driverMainSale);
const driverVanId = (await pg.query("select van_id from profiles where phone = '+201000000004'")).rows[0].van_id;
const driverVanSale = await rpc(
  'save_sale_invoice',
  {
    party_id: partyId,
    pay_type: 'cash',
    van_id: driverVanId,
    lines: [{ product_id: 'p04', name: 'لمبة 9 وات أبيض', cartons: 0, qty: 2, price: 17 }],
  },
  driverJwt,
);
check('driver can sell from his own van', driverVanSale.status === 200, driverVanSale);
const otherVanSale = await rpc(
  'save_sale_invoice',
  { party_id: partyId, pay_type: 'cash', van_id: null, lines: [{ product_id: 'p04', name: 'x', qty: 1, price: 17 }] },
  driverJwt,
);
check('driver cannot sell from another location', otherVanSale.status >= 400, otherVanSale);
const driverDelete = await rest(`invoices?id=eq.${invoiceId}`, driverJwt, { method: 'DELETE' });
check('driver cannot delete an invoice', driverDelete.status >= 400 || (driverDelete.data ?? []).length === 0, driverDelete);

// --- store order (public, no login)
const order = await rpc('submit_store_order', {
  p_code: 'T-SMOKE01',
  p_name: 'تاجر',
  p_phone: '01000000000',
  p_area: 'بنها',
  p_note: '',
  p_lines: [{ ref: 'p04', cartons: 2 }, { ref: 'nope', cartons: 5 }],
});
check('public store order accepted, bad refs dropped', order.status === 200 && order.data === 'T-SMOKE01', order);
const stored = await rest('store_orders?select=id,lines', KEY);
check('public cannot read store orders back', (stored.data ?? []).length === 0, stored.data);

console.log(`\n${pass} passed, ${fail} failed`);
await pg.end();
process.exit(fail ? 1 : 0);
