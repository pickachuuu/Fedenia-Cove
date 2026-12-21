'use server';

import { staffSnapshot } from '../../../../../supabase/functions/_shared/demo/snapshot';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { requireStaffSession } from '../../lib/require-staff-session';
import { describeChange } from '../../../../../supabase/functions/operations-demo/activity';
import { logTemporary, previewId, temporaryWorkspace } from '../../lib/temporary-workspace';
import { allowed, applyChange } from '../../../../../supabase/functions/operations-demo/actions';
import { demoRequest, type DemoRequest, type DemoResponse } from '../../../../../supabase/functions/_shared/demo/commands';
import { createRequestClient, getAuthConfig } from '../../lib/supabase';

export async function requestDemo(body: DemoRequest, expectedPreview: string | null, operationId?: string): Promise<DemoResponse & { expires?: number; denied?: boolean; service?: {paused:boolean;notice?:string} }> {
  const id = await previewId();
  if (id !== expectedPreview) return { error: 'Workspace changed. Reload before continuing.' };
  if (id) {
    const session = await requireStaffSession();
    if (!session.permissions.some((permission) => ['guests.view', 'reservations.view', 'calendar.view', 'accommodations.view'].includes(permission))) {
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
      const space = input.change.kind === 'room' ? input.change : undefined;
      const existing = before.rooms.find(room => room.id === space?.id)?.photoIds ?? [];
      const activities = before.policy.catalog?.addons ?? [];
      const catalog = input.change.kind === 'policy' ? input.change.policy.catalog : undefined;
      if (catalog?.addons.some(a => a.photoId && (!preview.photos.has(a.photoId) ||
          before.rooms.some(r => r.photoIds?.includes(a.photoId!)) ||
          activities.some(old => old.photoId === a.photoId && old.id !== a.id)))) {
        return { error: 'Photo unavailable. Reopen the activity and upload again.' };
      }
      if (space?.photoIds?.some(photo => !preview.photos.has(photo) || activities.some(a => a.photoId === photo) ||
          (!existing.includes(photo) && before.rooms.some(room => room.photoIds?.includes(photo))))) {
        return { error: 'Photo unavailable. Reopen the space and try again.' };
      }
      const { error } = applyChange(store, input.change, session.permissions.includes('guests.view'), session.role === 'resort_admin');
      if (error) return { error };
      if (catalog) {
        for (const old of activities) {
          if (old.photoId && !catalog.addons.some(a => a.photoId === old.photoId)) preview.photos.delete(old.photoId);
        }
      }
      if (space?.photoIds) {
        for (const photo of existing) if (!space.photoIds.includes(photo)) preview.photos.delete(photo);
      }
      logTemporary(preview, session.actor, describeChange(input.change, before, store.getState()));
      preview.version++;
    }
    return { snapshot: staffSnapshot(store.getState(), preview.version, session.permissions) };
  }

  const config = getAuthConfig();
  if (!config || !(process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true')) {
    return { error: 'The shared demo is disabled.' };
  }
  const client = await createRequestClient(config);
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { denied:true, error: 'Sign in again to access the shared demo.' };
  const { data, error } = await client.functions.invoke<DemoResponse>('operations-demo', {
    // Older handlers must reject new assignment fields rather than discard them.
    body: 'change' in body && body.change.kind === 'policy' && body.change.policy.catalog?.addons.some(a => a.photoId)
      ? { activityPhotoRequest: body, operationId } : 'change' in body ? { unitRequest: body, operationId } : { guestRequest: body },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error instanceof FunctionsHttpError) {
    if (error.context.status>=500) throw new Error('Service unavailable');
    if (error.context.status===401 || (error.context.status===403 && !('change' in body)))
      return {denied:true,error:'Sign in again.'};
    const response = await error.context.json().catch(() => null);
    if (typeof response?.error === 'string') return { error: response.error };
  }
  if (error || !data) throw new Error('Unable to reach the shared demo.');
  return { ...data, expires: session.expires_at };
}
