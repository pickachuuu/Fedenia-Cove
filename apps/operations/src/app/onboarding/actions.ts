'use server';

import { redirect } from 'next/navigation';
import { checkStaffInvitation, isStaffInviteToken } from '../../features/team/staff-onboarding';
import { staffPasswordMinLength } from '../../features/team/types';
import { createRequestClient, createTransientAuthClient, getAuthConfig } from '../../lib/supabase';

export type OnboardingFeedback = { error: string; resume: boolean } | null;

const setupUnavailable = 'Staff setup is temporarily unavailable. Try again in a moment.';
const invalidInvitation = 'This invitation is invalid or has expired. Ask your resort admin for a new link.';

export async function completeOnboarding(previous: OnboardingFeedback, formData: FormData): Promise<OnboardingFeedback> {
  const name = formData.get('name');
  const password = formData.get('password');
  const tokenHash = formData.get('token_hash');
  let resume = previous?.resume ?? false;
  const failure = (error: string) => ({ error, resume });

  const fullName = typeof name === 'string' ? name.trim() : '';
  if (!fullName || fullName.length > 120) return failure('Enter your full name using up to 120 characters.');
  if (typeof password !== 'string' || password.length < staffPasswordMinLength || !password.trim()) {
    return failure(`Use a password of at least ${staffPasswordMinLength} characters.`);
  }
  if (password.length > 72 || new TextEncoder().encode(password).length > 72) {
    return failure('Use a shorter password. The limit is 72 bytes.');
  }
  if (password !== formData.get('password_confirmation')) return failure('Enter the same password in both fields.');

  const config = getAuthConfig();
  if (!config) return failure(setupUnavailable);

  const supabase = await createRequestClient(config, true);
  if (tokenHash !== null) {
    if (!isStaffInviteToken(tokenHash)) return failure(invalidInvitation);

    const invitationClient = createTransientAuthClient(config);
    const { data, error } = await invitationClient.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });
    if (error || !data.session) {
      return failure(error?.status === 429 || (error?.status ?? 0) >= 500 ? setupUnavailable : invalidInvitation);
    }
    const invitation = await checkStaffInvitation(invitationClient, config.propertyId);
    if (invitation === 'missing') return failure(invalidInvitation);

    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    if (sessionError) return failure(setupUnavailable);
    resume = true;
    if (invitation === 'unavailable') return failure(setupUnavailable);
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return failure(invalidInvitation);

    const invitation = await checkStaffInvitation(supabase, config.propertyId);
    if (invitation !== 'pending') return failure(invitation === 'unavailable' ? setupUnavailable : invalidInvitation);
  }

  const { error: profileError } = await supabase.auth.updateUser({ password, data: { full_name: fullName } });
  if (profileError?.code === 'weak_password') return failure('Choose a stronger password and try again.');
  if (profileError) return failure(setupUnavailable);

  const { error: activationError } = await supabase.rpc('complete_staff_onboarding', { p_property_id: config.propertyId });
  if (activationError) {
    if (activationError.code === 'PT403') return failure(invalidInvitation);
    console.error('Operations staff activation failed', { code: activationError.code });
    return failure(setupUnavailable);
  }

  redirect('/');
}
