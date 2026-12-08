import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SERVICE_ROLE_KEY, authEmail, isSupabase } from '@/lib/env';
import { localCreateUser, localSetPassword } from '@/lib/auth-local';
import type { Auth, Role } from '@/lib/types';

/**
 * Owner-only user management. On Supabase the user is created with the service
 * role on the server (no public sign-up), then the profile row is written with
 * the owner's own client so RLS stays the boundary.
 */

function serviceClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type NewUser = {
  phone: string;
  password: string;
  full_name: string;
  role: Role;
  van_id: string | null;
};

export async function createUser(auth: Auth, input: NewUser): Promise<string> {
  if (auth.profile.role !== 'owner') throw new Error('المالك بس اللي يضيف مستخدمين.');
  if (input.password.length < 6) throw new Error('الباسورد 6 حروف على الأقل.');

  if (!isSupabase) return localCreateUser(input);

  if (!SERVICE_ROLE_KEY) throw new Error('مفتاح service_role مش متظبط على السيرفر.');
  const admin = serviceClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: authEmail(input.phone),
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.full_name, phone: input.phone },
  });
  if (error || !data.user) throw new Error(error?.message || 'مش قادر أعمل المستخدم.');
  const { error: profileError } = await auth.db.from('profiles').insert({
    id: data.user.id,
    full_name: input.full_name,
    phone: input.phone,
    role: input.role,
    van_id: input.van_id,
    active: true,
  });
  if (profileError) throw new Error(profileError.message);
  return data.user.id;
}

export async function setPassword(auth: Auth, userId: string, phone: string, password: string) {
  if (auth.profile.role !== 'owner') throw new Error('المالك بس اللي يغيّر الباسورد.');
  if (password.length < 6) throw new Error('الباسورد 6 حروف على الأقل.');
  if (!isSupabase) return localSetPassword(phone, password);
  const admin = serviceClient();
  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) throw new Error(error.message);
}
