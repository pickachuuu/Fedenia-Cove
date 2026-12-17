'use server';

import { z } from 'zod';
import { staffPasswordMinLength } from '../../features/team/types';
import { checkStaffAccess } from '../../lib/staff-session';
import { clearSessionCookies, createTransientAuthClient, getAuthConfig } from '../../lib/supabase';

type Recovery = { step: 'request' | 'verify' | 'done'; email?: string; error?: string };
const unavailable = 'Password recovery is unavailable. Please try again later.';
const invalid = 'This code is invalid or expired. Check the email address and use your latest code.';

export async function recoverPassword(_previous: Recovery, form: FormData): Promise<Recovery> {
  const email = z.email().safeParse(String(form.get('email') ?? '').trim()).data;
  if (!email) return { step: 'request', error: 'Enter a valid email address.' };
  const config = getAuthConfig();
  if (!config) return { step: 'request', error: unavailable };
  const client = createTransientAuthClient(config);
  if (form.get('intent') === 'change') return { step: 'request' };
  if (form.get('intent') === 'request') {
    try {
      const { error } = await client.auth.resetPasswordForEmail(email);
      if (error && (!error.status || error.status >= 500)) return { step: 'request', email, error: unavailable };
      // Keep the response identical for unknown addresses and rate-limited accounts.
      return { step: 'verify', email };
    } catch {
      return { step: 'request', email, error: unavailable };
    }
  }

  const failure = (error: string): Recovery => ({ step: 'verify', email, error });
  const token = String(form.get('code') ?? '').trim();
  const password = form.get('password');
  if (!/^\d{6,10}$/.test(token)) return failure('Enter the numeric code from your email.');
  if (typeof password !== 'string' || password.length < staffPasswordMinLength || !password.trim()) {
    return failure('Use at least ' + staffPasswordMinLength + ' characters.');
  }
  if (new TextEncoder().encode(password).length > 72) return failure('Use a shorter password. The limit is 72 bytes.');
  if (password !== form.get('confirmation')) return failure('Enter the same password in both fields.');

  try {
    // Keep recovery credentials isolated from any existing staff session.
    const { data, error } = await client.auth.verifyOtp({ email, token, type: 'recovery' });
    if (error || !data.session || !data.user) return failure(invalid);
    const access = await checkStaffAccess(client, data.user, config.propertyId);
    if (!access.role) return { step: 'request', email, error: 'Unable to verify staff access. Contact your resort admin.' };
    const result = await client.auth.updateUser({ password });
    if (result.error) return { step: 'request', email, error: 'Request another code and choose a different, strong password.' };
    await clearSessionCookies();
    return { step: 'done' };
  } catch {
    return { step: 'request', email, error: unavailable };
  } finally {
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}
