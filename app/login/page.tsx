import type { Metadata } from 'next';
import LoginForm from './LoginForm';
import { LOGIN_MESSAGES, safeNextPath } from '@/lib/login';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Accesso editor | Il giorno da custodire',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string }>;
}) {
  const params = await searchParams;

  return <LoginForm nextPath={safeNextPath(params.next)} message={params.error && Object.hasOwn(LOGIN_MESSAGES, params.error) ? LOGIN_MESSAGES[params.error] : ''} />;
}
