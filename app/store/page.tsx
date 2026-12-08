import { redirect } from 'next/navigation';

/** The public storefront is still the proven static page; the real one lands
 *  with the store module (docs/01-scope.md phase 3). */
export default function StorePage() {
  redirect('/store.html');
}
