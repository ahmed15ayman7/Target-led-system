/**
 * Where the app talks to the database. Server-only: the browser never holds a
 * Supabase key, every read and write goes through a Server Component or a
 * Server Action that carries the signed-in user's access token.
 *
 * Production: the hosted Supabase project (PostgREST + Supabase Auth).
 * Local development: db/local/start.sh runs Postgres 16 plus a real PostgREST
 * with the same JWT contract, so the code path below is identical.
 *
 * The local password adapter is development-only and refuses to run anywhere
 * that looks like a deployment (see assertLocalAllowed).
 */
import crypto from 'node:crypto';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const LOCAL_API_URL = process.env.LOCAL_API_URL || 'http://127.0.0.1:3001';
export const LOCAL_JWT_SECRET =
  process.env.LOCAL_JWT_SECRET || 'target-local-dev-jwt-secret-not-for-production';

/** True when a real Supabase project is configured. */
export const isSupabase = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * The local stand-in for Supabase's anon key: a JWT PostgREST accepts for
 * anonymous requests. Supabase's anon key is the same thing, signed by the
 * project.
 */
function localAnonKey(): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const h = enc({ alg: 'HS256', typ: 'JWT' });
  const p = enc({ role: 'anon', iss: 'target-local', iat: 1700000000, exp: 2000000000 });
  return h + '.' + p + '.' + crypto.createHmac('sha256', LOCAL_JWT_SECRET).update(h + '.' + p).digest('base64url');
}

export const API_URL = isSupabase ? SUPABASE_URL : LOCAL_API_URL;
export const API_KEY = isSupabase ? SUPABASE_ANON_KEY : localAnonKey();

/**
 * Supabase's phone provider needs an SMS service, which this business does not
 * have and does not need. docs/03-roles-and-auth.md already names the fallback:
 * the mobile number stays the only thing the user types, and it maps to a
 * synthetic email identity that no one can register or receive mail at.
 */
export const AUTH_EMAIL_DOMAIN = process.env.AUTH_EMAIL_DOMAIN || 'target.local';

/** +201012345678 -> 201012345678@target.local (Supabase emails have no leading +). */
export function authEmail(phoneE164: string): string {
  return phoneE164.replace(/^\+/, '') + '@' + AUTH_EMAIL_DOMAIN;
}

/** The name of the cookie that carries the local development session. */
export const LOCAL_COOKIE = 'tg_local';

/**
 * The local adapter may only run on a developer machine. On Vercel, or in a
 * production build, it throws instead of quietly becoming a second way in.
 */
export function assertLocalAllowed(): void {
  if (isSupabase) return;
  const deployed = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  if (deployed || process.env.NODE_ENV === 'production') {
    throw new Error(
      'Local auth adapter refused: this is not a development machine. ' +
        'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }
}
