// Mints a local PostgREST JWT for a dev user, the same shape Supabase issues.
// Usage: node db/local/jwt.mjs +201000000001
import crypto from 'node:crypto';

const SECRET = process.env.LOCAL_JWT_SECRET || 'target-local-dev-jwt-secret-not-for-production';

export function mint(phone, sub, ttlSeconds = 60 * 60 * 24 * 7) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { sub, phone, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + ttlSeconds };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = enc(header) + '.' + enc(payload);
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}

if (process.argv[2]) {
  const { Client } = await import('pg');
  const c = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/target' });
  await c.connect();
  const row = (await c.query('select id from auth.users where phone = $1', [process.argv[2]])).rows[0];
  await c.end();
  if (!row) throw new Error('no such dev user');
  console.log(mint(process.argv[2], row.id));
}
