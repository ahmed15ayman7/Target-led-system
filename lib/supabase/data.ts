import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { API_KEY, API_URL } from '@/lib/env';

/**
 * A Supabase client that carries one user's access token, so every request runs
 * under that user's RLS policies. Same call in production and locally.
 */
export function dataClient(accessToken: string): SupabaseClient {
  // supabase-js puts its own `Authorization: Bearer <anon key>` on every request,
  // which drops the caller's RLS identity (auth.uid() comes back null). Wrap fetch
  // so the signed-in user's token always wins.
  const withUserToken: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(input as RequestInfo, { ...init, headers });
  };
  return createClient(API_URL, API_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` }, fetch: withUserToken },
  });
}

/** The signed-in user's client, from an auth result. */
export type Db = SupabaseClient;
