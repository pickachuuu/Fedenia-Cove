import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaffSession } from '../../lib/staff-session';
import { AuthPage } from '../auth-page';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ session?: string | string[] }> }) {
  const { session } = await searchParams;
  const description = session === 'expired'
    ? 'Your session has expired. Sign in again to return to Operations.'
    : session === 'unavailable'
      ? 'We couldn’t check your session. Try signing in again in a moment.'
      : 'Sign in to manage reservations and prepare for upcoming arrivals.';

  if (session !== 'expired' && session !== 'unavailable' && await getStaffSession()) redirect('/');
  return (
    <AuthPage title="Staff sign-in" description={description}>
      <LoginForm />
    </AuthPage>
  );
}
