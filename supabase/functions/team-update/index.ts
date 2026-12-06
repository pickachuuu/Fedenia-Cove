import { readRoster, TeamError, teamEndpoint, uuidPattern } from '../_shared/team.ts';
import type { TeamAction } from '../_shared/team-types.ts';

function parseAction(body: unknown): TeamAction {
  if (!body || typeof body !== 'object') throw new TeamError(400, 'Enter a valid team action.');
  const input = body as Record<string, unknown>;
  const { action, id, role, isActive } = input;
  const validRole = role === 'resort_admin' || role === 'reservations_staff';

  if (action === 'save_invitation') {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new TeamError(400, 'Enter a valid email address.');
    }
    if (!validRole) throw new TeamError(400, 'Choose a valid staff role.');
    return { action, email, role };
  }
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new TeamError(400, 'Choose a valid team record.');
  }
  if (action === 'cancel_invitation') return { action, id };
  if (action === 'change_role' && validRole) return { action, id, role };
  if (action === 'set_access' && typeof isActive === 'boolean') return { action, id, isActive };
  throw new TeamError(400, 'Enter a valid team action.');
}

Deno.serve(teamEndpoint(async (request, { admin, propertyId, actorId }) => {
  const change = parseAction(await request.json().catch(() => null));
  if (change.action === 'save_invitation') {
    const members = await readRoster(admin, propertyId);
    if (members.some(({ email }) => email?.trim().toLowerCase() === change.email)) {
      throw new TeamError(409, 'This email already belongs to a team member. Manage access in Team members.');
    }
  }
  const { error } = await admin.rpc('update_team', {
    p_property_id: propertyId,
    p_actor_id: actorId,
    p_action: change.action,
    p_target_id: 'id' in change ? change.id : null,
    p_email: 'email' in change ? change.email : null,
    p_role: 'role' in change ? change.role : null,
    p_active: 'isActive' in change ? change.isActive : null,
  });
  if (error) {
    if (/^PT(400|403|404|409)$/.test(error.code)) {
      throw new TeamError(Number(error.code.slice(2)), error.message);
    }
    throw error;
  }
  return { ok: true };
}));
