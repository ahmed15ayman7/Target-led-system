import { redirect } from 'next/navigation';

// Rendered per request: these pages read the session, so they must never be
// prerendered at build time.
export const dynamic = 'force-dynamic';

/** The public storefront is still the proven static page; the real one lands
 *  with the store module (docs/01-scope.md phase 3). */
export default function StorePage() {
  redirect('/store.html');
}
