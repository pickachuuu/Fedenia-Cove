import { activityAccess, activityPageSize, activityQuery } from '../_shared/activity.ts';
import { staffEndpoint, TeamError } from '../_shared/team.ts';

Deno.serve(staffEndpoint(async (request, { admin, propertyId, actorId, permissions }) => {
  if (!permissions.includes('activity.view_own')) throw new TeamError(403, 'You don’t have access to activity.');
  const query = activityQuery(await request.json().catch(() => null));
  const { data, error } = await admin.rpc('read_staff_activity', {
    p_property_id: propertyId, p_actor_id: actorId,
    p_modules: query.mine ? [] : activityAccess(permissions),
    p_module: query.module, p_search: query.search, p_days: query.days,
    p_offset: (query.page - 1) * activityPageSize, p_limit: activityPageSize,
  });
  if (error) throw error;
  return data;
}));
