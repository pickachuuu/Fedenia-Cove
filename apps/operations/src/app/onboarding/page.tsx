import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkStaffInvitation, isStaffInviteToken } from '../../features/team/staff-onboarding';
import { checkStaffAccess } from '../../lib/staff-session';
import { createRequestClient, getAuthConfig } from '../../lib/supabase';
import { AuthPage } from '../auth-page';
import { OnboardingForm } from './onboarding-form';

export const metadata: Metadata = { title: 'Set up your staff account', referrer: 'no-referrer', robots: { index: false } };

async function getOnboardingStatus() {
  const config = getAuthConfig();
  if (!config) return 'unavailable';
  const supabase = await createRequestClient(config);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 'missing';

  const invitation = await checkStaffInvitation(supabase, config.propertyId);
  if (invitation === 'missing' && (await checkStaffAccess(supabase, user, config.propertyId)).role !== null) redirect('/');
  return invitation;
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ token_hash?: string | string[] }> }) {
  const { token_hash: tokenHash } = await searchParams;
  const hasLink = isStaffInviteToken(tokenHash);
  const status = hasLink ? 'pending' : await getOnboardingStatus();

  if (status !== 'pending') {
    return (
      <AuthPage title="Set up your staff account" description={status === 'unavailable'
        ? 'Staff setup is temporarily unavailable. Try opening your invitation again in a moment.'
        : 'Open the invitation email from Fedenia Cove Operations to set up your account.'}>
        <Link href="/login" className="link text-sm font-medium underline underline-offset-2">Back to sign in</Link>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Set up your staff account" description="Enter your full name and choose a password for Fedenia Cove Operations.">
      <OnboardingForm tokenHash={hasLink ? tokenHash : undefined} />
    </AuthPage>
  );
}
