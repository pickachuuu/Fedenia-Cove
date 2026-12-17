'use server';

import type { ScheduledKind, TemplateKind } from '../../../../../../supabase/functions/_shared/demo/email-templates';
import { requireStaffSession } from '../../../lib/require-staff-session';
import { getAuthConfig, createRequestClient } from '../../../lib/supabase';
import { previewId } from '../../../lib/temporary-workspace';

export type EmailSettings = {
  paused: ScheduledKind[];
  tests: Partial<Record<TemplateKind, { at: string; status: string }>>;
};
type Command = { action: 'settings' } | { action: 'toggle'; kind: ScheduledKind; enabled: boolean }
  | { action: 'test'; id: string; kind: TemplateKind; day: string };

export async function emailCommand(emailSettings: Command): Promise<EmailSettings | { accepted: true } | { error: string }> {
  const config = getAuthConfig();
  const staff = await requireStaffSession();
  if (!config || staff.role !== 'resort_admin' || await previewId() ||
    (process.env.NODE_ENV !== 'development' && process.env.OPERATIONS_PREVIEW_RESERVATIONS !== 'true')) {
    return { error: 'Email settings require the shared demo and admin access.' };
  }
  const client = await createRequestClient(config);
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { error: 'Sign in again to manage email.' };
  try {
    const { data, error } = await client.functions.invoke('operations-demo', {
      body: { emailSettings }, headers: { Authorization: 'Bearer ' + session.access_token },
    });
    if (!error && data) return data;
  } catch {
    // Do not automatically repeat an uncertain send.
  }
  return { error: 'Could not verify the result. Refresh before trying again.' };
}
