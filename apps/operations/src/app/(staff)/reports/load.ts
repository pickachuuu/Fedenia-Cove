'use server';

import { requestDemo } from '../../../features/reservations/demo-api';
import { requireStaffPage } from '../../../lib/require-staff-session';
import { getAuthConfig, createRequestClient } from '../../../lib/supabase';
import { previewId, temporaryWorkspace } from '../../../lib/temporary-workspace';
import { report, validFilters, type Filters } from '../../../../../../supabase/functions/_shared/demo/reports';

export async function loadReport(filters: Filters) {
  const session = await requireStaffPage('/reports');
  if (session.role !== 'resort_admin' || !session.permissions.includes('reservations.view') || !validFilters(filters))
    return null;
  const id = await previewId();
  if (id) {
    const state = temporaryWorkspace(id, session.actor).store.getState();
    return report(state.rooms, state.reservations, filters);
  }
  const config = getAuthConfig();
  if (!config || !(process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true'))
    return null;
  const client = await createRequestClient(config);
  const {
    data: { session: auth },
  } = await client.auth.getSession();
  if (!auth) return null;
  const { data, error } = await client.functions.invoke<ReturnType<typeof report>>('operations-demo', {
    body: { report: filters },
    headers: { Authorization: 'Bearer ' + auth.access_token },
  });
  if (error || !data?.metrics) return null;
  if (data.basis === (filters.basis ?? 'stay')) return data;
  // During a rolling upgrade a legacy report mixes date bases. Recompute only from
  // the authorized staff snapshot after the admin report request succeeded.
  if (data.basis !== undefined) return null;
  const response = await requestDemo({ kind: 'load' }, null);
  return 'snapshot' in response ? report(response.snapshot.rooms, response.snapshot.reservations, filters) : null;
}
