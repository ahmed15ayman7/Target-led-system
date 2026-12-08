// Prints the local "anon key": a JWT PostgREST accepts for anonymous requests,
// which is exactly what Supabase's anon key is.
import crypto from 'node:crypto';
const secret = process.env.LOCAL_JWT_SECRET || 'target-local-dev-jwt-secret-not-for-production';
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const h = enc({ alg: 'HS256', typ: 'JWT' });
const p = enc({ role: 'anon', iss: 'target-local', iat: 1700000000, exp: 2000000000 });
console.log(h + '.' + p + '.' + crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url'));
