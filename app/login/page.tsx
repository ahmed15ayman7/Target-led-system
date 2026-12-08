import { redirect } from 'next/navigation';
import Facets from '@/components/Facets';
import { getAuth } from '@/lib/auth';
import { isSupabase } from '@/lib/env';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const auth = await getAuth();
  if (auth) redirect('/home');
  return (
    <div className="login">
      <div className="bg">
        <Facets />
      </div>
      <LoginForm localMode={!isSupabase} />
    </div>
  );
}
