'use server';

import { activityPageSize, activityQuery, type ActivityPage } from '../../../../../../supabase/functions/_shared/activity';
import { requireStaffSession } from '../../../lib/require-staff-session';
import { createRequestClient, getAuthConfig } from '../../../lib/supabase';
import { previewId, temporaryWorkspace } from '../../../lib/temporary-workspace';

export async function loadActivity(input: unknown, expectedPreview: string | null): Promise<ActivityPage | null> {
  const session = await requireStaffSession();
  if (!session.permissions.includes('activity.view_own')) return null;
  const id = await previewId();
  if (id !== expectedPreview) return null;
  const query = activityQuery(input);
  if (id) {
    // Temporary workspaces are scoped to one actor and never read the shared log.
    const { activity, store } = temporaryWorkspace(id, session.actor);
    const since = Date.parse(store.getState().startDate + 'T00:00:00+08:00') - ((query.days ?? 1) - 1) * 86400000;
    const matches = activity.filter(row => (!query.module || row.module === query.module)
      && (!query.days || Date.parse(row.at) >= since)
      && [row.actor, row.action, row.target].join(' ').toLowerCase().includes(query.search.toLowerCase()));
    const offset = (query.page - 1) * activityPageSize;
    return { rows: matches.slice(offset, offset + activityPageSize), total: matches.length };
  }
  const config = getAuthConfig();
  if (!config) return null;
  const client = await createRequestClient(config);
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) return null;
  const { data, error } = await client.functions.invoke<ActivityPage>('activity-log', {
    body: query, headers: { Authorization: 'Bearer ' + auth.session.access_token },
  });
  return error ? null : data;
}
