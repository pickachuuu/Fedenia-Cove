'use server';

import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { checkStaffAccess } from '../lib/staff-session';
import { clearSessionCookies, createRequestClient, createTransientAuthClient, getAuthConfig } from '../lib/supabase';

const signInFailure = 'Check your staff email and password. Contact your resort admin if you still can’t sign in.';
const serviceUnavailable = 'The sign-in service is temporarily unavailable. Try again in a moment.';
const confirmEmail = 'Confirm your staff account email before signing in.';

export async function signIn(_previousState: string | null, formData: FormData) {
  const emailField = formData.get('email');
  const password = formData.get('password');
  const email = typeof emailField === 'string' ? emailField.trim() : '';

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== 'string' || !password || password.length > 1024) {
    return signInFailure;
  }

  const config = getAuthConfig();
  if (!config) return 'Sign-in is temporarily unavailable. Please contact your resort admin.';

  // Keep the password session in memory until the staff authorization check succeeds.
  const supabase = createTransientAuthClient(config);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return 'Too many sign-in attempts. Wait a moment and try again.';
    if (error.code === 'email_not_confirmed') return confirmEmail;
    if (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500) {
      console.error('Operations password sign-in service failed', { code: error.code, status: error.status });
      return serviceUnavailable;
    }
    return signInFailure;
  }
  if (!data.session || !data.user) return serviceUnavailable;

  const access = await checkStaffAccess(supabase, data.user, config.propertyId);
  if (access.role === null) {
    await supabase.auth.signOut({ scope: 'local' });
    if (access.failure === 'unavailable') return 'Staff access is temporarily unavailable. Try again in a moment.';
    if (access.failure === 'unconfirmed') return confirmEmail;
    return 'This account needs an active Fedenia Cove staff membership. Contact your resort admin.';
  }

  const browserSession = await createRequestClient(config, true);
  const { error: sessionError } = await browserSession.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (sessionError) {
    console.error('Operations browser session setup failed', { code: sessionError.code, status: sessionError.status });
    await clearSessionCookies();
    await supabase.auth.signOut({ scope: 'local' });
    return 'Operations couldn’t start your browser session. Try signing in again.';
  }

  // A logging outage must not lock verified staff out of Operations.
  const { error: logError } = await supabase.rpc('record_staff_sign_in', { p_property_id: config.propertyId });
  if (logError) console.error('Could not record staff sign-in', { code: logError.code });

  redirect('/');
}

export async function signOut() {
  const config = getAuthConfig();

  try {
    if (config) {
      const supabase = await createRequestClient(config, true);
      await supabase.auth.signOut({ scope: 'local' });
    }
  } finally {
    await clearSessionCookies();
  }

  redirect('/login');
}
