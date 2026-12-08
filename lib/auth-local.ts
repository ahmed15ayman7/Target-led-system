import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { API_KEY, API_URL, LOCAL_JWT_SECRET, assertLocalAllowed } from '@/lib/env';

/**
 * Development-only sign-in. Passwords are checked inside Postgres by
 * public.local_login() (see db/local/stubs.sql) and a JWT is minted with the
 * same claims PostgREST expects, so the app's data path is unchanged.
 *
 * Every entry point calls assertLocalAllowed() first: this file cannot run on a
 * deployment, even if someone sets the environment up to look like a dev box.
 */

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function mintJwt(sub: string, phone: string): string {
  assertLocalAllowed();
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      sub,
      phone,
      role: 'authenticated',
      aud: 'authenticated',
      iat: now,
      exp: now + 60 * 60 * 24 * 14,
    }),
  );
  const body = header + '.' + payload;
  const sig = crypto.createHmac('sha256', LOCAL_JWT_SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}

export function verifyLocalJwt(token: string): { sub: string } | null {
  assertLocalAllowed();
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const expected = crypto
    .createHmac('sha256', LOCAL_JWT_SECRET)
    .update(parts[0] + '.' + parts[1])
    .digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(parts[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as {
      sub?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) return null;
    return { sub: payload.sub };
  } catch {
    return null;
  }
}

function anonClient() {
  return createClient(API_URL, API_KEY, { auth: { persistSession: false } });
}

export async function localCheckPassword(phone: string, password: string): Promise<string | null> {
  assertLocalAllowed();
  const { data, error } = await anonClient().rpc('local_login', {
    p_phone: phone,
    p_password: password,
  });
  if (error) throw new Error(error.message);
  return (data as string | null) ?? null;
}

export async function localCreateUser(input: {
  phone: string;
  password: string;
  full_name: string;
  role: string;
  van_id: string | null;
}): Promise<string> {
  assertLocalAllowed();
  const { data, error } = await anonClient().rpc('local_create_user', {
    p_phone: input.phone,
    p_password: input.password,
    p_name: input.full_name,
    p_role: input.role,
    p_van: input.van_id,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function localSetPassword(phone: string, password: string): Promise<void> {
  assertLocalAllowed();
  const { error } = await anonClient().rpc('local_set_password', {
    p_phone: phone,
    p_password: password,
  });
  if (error) throw new Error(error.message);
}
