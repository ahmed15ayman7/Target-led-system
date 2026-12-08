'use server';

import { redirect } from 'next/navigation';
import { signIn, signOut } from '@/lib/auth';
import { toE164 } from '@/lib/format';

export type LoginState = { error?: string };

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const phone = String(formData.get('phone') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!phone || !password) return { error: 'اكتب الموبايل والباسورد.' };
  if (password.length < 6) return { error: 'الباسورد 6 حروف على الأقل.' };
  const result = await signIn(toE164(phone), password);
  if (result.error) return { error: result.error };
  redirect('/home');
}

export async function logoutAction() {
  await signOut();
}
