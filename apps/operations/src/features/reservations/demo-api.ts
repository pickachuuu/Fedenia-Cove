'use server';

import { FunctionsHttpError } from '@supabase/supabase-js';
import { requireStaffSession } from '../../lib/require-staff-session';
import { describeChange } from '../../../../../supabase/functions/operations-demo/activity';
import { logTemporary, previewId, temporaryWorkspace } from '../../lib/temporary-workspace';
import { allowed, applyChange } from '../../../../../supabase/functions/operations-demo/actions';
import { demoRequest, type DemoRequest, type DemoResponse } from '../../../../../supabase/functions/_shared/demo/commands';
import { createRequestClient, getAuthConfig } from '../../lib/supabase';

export async function requestDemo(body: DemoRequest, expectedPreview: string | null): Promise<DemoResponse> {
  const id = await previewId();
  if (id !== expectedPreview) return { error: 'Workspace changed. Reload before continuing.' };
  if (id) {
    const session = await requireStaffSession();
    if (!session.permissions.some((permission) => ['reservations.view', 'calendar.view', 'accommodations.view'].includes(permission))) {
      return { error: 'Booking data is unavailable for this role.' };
    }
    const parsed = demoRequest.safeParse(body);
    if (!parsed.success) return { error: 'Check the details and try again.' };
    const input = parsed.data;
    const preview = temporaryWorkspace(id, session.actor);
    const { store } = preview;
    const previous = store.getState().reservations;
    store.getState().expireHolds();
    if (previous !== store.getState().reservations) preview.version++;

    if ('change' in input) {
      if (!allowed(input.change, session.role, session.permissions)) return { error: 'Action not permitted.' };
      if (input.version !== preview.version) return { error: 'Temporary records changed. Please try again.', stale: true };
      const before = store.getState();
      const { error } = applyChange(store, input.change);
      if (error) return { error };
      logTemporary(preview, session.actor, describeChange(input.change, before, store.getState()));
      preview.version++;
    }
    const { startDate, policy, rooms, reservations, notifications } = store.getState();
    return { snapshot: { startDate, policy, rooms, reservations, notifications, version: preview.version } };
  }

  const config = getAuthConfig();
  if (!config || !(process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true')) {
    return { error: 'The shared demo is disabled.' };
  }
  const client = await createRequestClient(config);
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { error: 'Sign in again to access the shared demo.' };
  const { data, error } = await client.functions.invoke<DemoResponse>('operations-demo', {
    // Reject inventory writes on older handlers that would discard category or package fields.
    body: 'change' in body && ['policy', 'room', 'category', 'create', 'edit'].includes(body.change.kind) ? { inventoryRequest: body } : body,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error instanceof FunctionsHttpError) {
    const response = await error.context.json().catch(() => null);
    if (typeof response?.error === 'string') return { error: response.error };
  }
  if (error || !data) throw new Error('Unable to reach the shared demo.');
  return data;
}
