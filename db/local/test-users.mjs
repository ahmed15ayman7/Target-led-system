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
const ownerJwt = mint('+201000000001', owner.id);

const wrap = (t) => (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + t);
  return fetch(input, { ...init, headers });
};

// same shape the app's createUser() uses locally
const anonDb = createClient('http://127.0.0.1:3001', anon, { auth: { persistSession: false } });
const created = await anonDb.rpc('local_create_user', {
  p_phone: '+201000000009', p_password: 'secret123', p_name: 'مستخدم تجريبي ٩', p_role: 'accountant', p_van: null,
});
console.log('create:', created.error ? 'ERROR ' + created.error.message : 'id ' + created.data);

const ownerDb = createClient('http://127.0.0.1:3001', anon, {
  auth: { persistSession: false },
  global: { headers: { Authorization: 'Bearer ' + ownerJwt }, fetch: wrap(ownerJwt) },
});
const row = await ownerDb.from('profiles').select('id,full_name,role,active').eq('phone', '+201000000009').maybeSingle();
console.log('profile:', JSON.stringify(row.data));

// role change, the way adminUpdateProfile does it
const upd = await ownerDb.from('profiles').update({ role: 'warehouse' }).eq('id', row.data.id);
console.log('role change:', upd.error ? 'ERROR ' + upd.error.message : 'ok');
const after = await ownerDb.from('profiles').select('role').eq('id', row.data.id).maybeSingle();
console.log('role now:', after.data?.role);

// password change through the local RPC, then log in with it
const pw = await anonDb.rpc('local_set_password', { p_phone: '+201000000009', p_password: 'newpass456' });
console.log('set password:', pw.error ? 'ERROR ' + pw.error.message : 'ok');
const login = await anonDb.rpc('local_login', { p_phone: '+201000000009', p_password: 'newpass456' });
console.log('login with new password:', login.error ? 'ERROR ' + login.error.message : login.data === row.data.id ? 'ok' : 'wrong id');

await pg.query("delete from profiles where phone='+201000000009'");
await pg.query("delete from auth.users where phone='+201000000009'");
await pg.end();
