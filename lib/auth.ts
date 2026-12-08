import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { dataClient } from '@/lib/supabase/data';
import { supabaseAuthClient } from '@/lib/supabase/server';
import { LOCAL_COOKIE, assertLocalAllowed, authEmail, isSupabase } from '@/lib/env';
import { localCheckPassword, mintJwt, verifyLocalJwt } from '@/lib/auth-local';
import type { Auth, Profile, Role } from '@/lib/types';

async function profileFor(jwt: string, uid: string): Promise<Profile | null> {
  const db = dataClient(jwt);
  // Filter by the caller's own id: staff can read the whole profile list, so an
  // unfiltered maybeSingle() comes back with several rows and no profile.
  const { data, error } = await db
    .from('profiles')
    .select('id,full_name,phone,role,van_id,active')
    .eq('id', uid)
    .maybeSingle();
  if (error || !data) return null;
  const profile = data as Profile;
  if (!profile.active) return null;
  return profile;
}

/** The signed-in user, or null. Never trusts the cookie on its own. */
export async function getAuth(): Promise<Auth | null> {
  let jwt: string | null = null;
  let uid: string | null = null;
  if (isSupabase) {
    const sb = await supabaseAuthClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData?.user) return null;
    uid = userData.user.id;
    const { data: sessionData } = await sb.auth.getSession();
    jwt = sessionData.session?.access_token ?? null;
  } else {
    assertLocalAllowed();
    const token = (await cookies()).get(LOCAL_COOKIE)?.value;
    if (!token) return null;
    const claims = verifyLocalJwt(token);
    if (!claims) return null;
    uid = claims.sub;
    jwt = token;
  }
  if (!jwt || !uid) return null;
  const profile = await profileFor(jwt, uid);
  if (!profile) return null;
  return { jwt, profile, db: dataClient(jwt) };
}

/** For every signed-in screen. */
export async function requireAuth(): Promise<Auth> {
  const auth = await getAuth();
  if (!auth) redirect('/login');
  return auth;
}

export function can(role: Role, roles: Role[]): boolean {
  return roles.includes(role);
}

/** Screens that only some roles may open. */
export async function requireRole(roles: Role[]): Promise<Auth> {
  const auth = await requireAuth();
  if (!can(auth.profile.role, roles)) redirect('/home');
  return auth;
}

export type SignInResult = { error?: string };

/** Phone + password, no public sign-up (docs/03-roles-and-auth.md). */
export async function signIn(phoneE164: string, password: string): Promise<SignInResult> {
  if (isSupabase) {
    const sb = await supabaseAuthClient();
    const { error } = await sb.auth.signInWithPassword({ email: authEmail(phoneE164), password });
    if (!error) return {};
    const raw = `${error.message ?? ''} ${(error as { code?: string }).code ?? ''}`;
    // Say what is actually wrong: a switched-off phone provider is a server
    // setting, not a wrong password, and telling the user "wrong password" would
    // send them hunting for a mistake they did not make.
    if (/phone_provider_disabled|phone logins are disabled/i.test(raw)) {
      return { error: 'الدخول بالموبايل مش مفعّل على السيرفر. لازم المسؤول يفعّل الدخول من إعدادات Supabase.' };
    }
    if (/email logins are disabled|email_provider_disabled/i.test(raw)) {
      return { error: 'الدخول مقفول على السيرفر. لازم المسؤول يفعّل تسجيل الدخول من إعدادات Supabase.' };
    }
    if (/signups not allowed|signup is disabled/i.test(raw)) {
      return { error: 'الحساب مش موجود. مفيش تسجيل مفتوح — المسؤول هو اللي يضيف المستخدمين.' };
    }
    if (/rate limit|too many/i.test(raw)) {
      return { error: 'محاولات كتير. استنى شوية وجرّب تاني.' };
    }
    return { error: 'الموبايل أو الباسورد غلط.' };
  }
  assertLocalAllowed();
  const id = await localCheckPassword(phoneE164, password);
  if (!id) return { error: 'الموبايل أو الباسورد غلط.' };
  const token = mintJwt(id, phoneE164);
  (await cookies()).set(LOCAL_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
  return {};
}

export async function signOut(): Promise<void> {
  if (isSupabase) {
    const sb = await supabaseAuthClient();
    await sb.auth.signOut();
  } else {
    (await cookies()).delete(LOCAL_COOKIE);
  }
  redirect('/login');
}
