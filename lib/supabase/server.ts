import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';

/** Supabase Auth client bound to the request cookies (@supabase/ssr). */
export async function supabaseAuthClient() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list: { name: string; value: string; options?: Record<string, unknown> }[]) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options as never);
        } catch {
          // Called from a Server Component render: the middleware refreshes the
          // session cookie instead, so nothing to do here.
        }
      },
    },
  });
}
