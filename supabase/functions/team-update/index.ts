import { isEditableStaffPermission, isStaffRole, type StaffRoleDefinition } from '../_shared/staff-permissions.ts';
import { readRoster, TeamError, teamEndpoint, uuidPattern } from '../_shared/team.ts';
import { teamActionPermissions, type TeamAction } from '../_shared/team-types.ts';

function parseAction(body: unknown): TeamAction {
  if (!body || typeof body !== 'object') throw new TeamError(400, 'Enter a valid team action.');
  const input = body as Record<string, unknown>;
  const { action, id, role, isActive } = input;
  const validRole = isStaffRole(role);

  if (action === 'save_staff_role') {
    const { targetRole, permissions, version } = input;
    const label = typeof input.label === 'string' ? input.label.trim() : '';
    if (!label || label.length > 60) throw new TeamError(400, 'Enter a role name of up to 60 characters.');
    if (!Array.isArray(permissions) || !permissions.every(isEditableStaffPermission) || new Set(permissions).size !== permissions.length) {
      throw new TeamError(400, 'Choose valid permissions for this role.');
    }
    if (targetRole === null && version === null) return { action, targetRole, label, permissions, version };
    if (isStaffRole(targetRole) && typeof version === 'number' && Number.isSafeInteger(version) && version > 0 && version <= 2_147_483_647) {
      return { action, targetRole, label, permissions, version };
    }
    throw new TeamError(400, 'Choose a valid role to edit.');
  }

  if (action === 'send_invitation') {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new TeamError(400, 'Enter a valid email address.');
    }
    if (!validRole) throw new TeamError(400, 'Choose a valid staff role.');
    return { action, email, role };
  }
  if (action !== 'resend_invitation' && action !== 'cancel_invitation' && action !== 'change_role' && action !== 'set_access') {
    throw new TeamError(400, 'Enter a valid team action.');
  }
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new TeamError(400, 'Choose a valid team record.');
  }
  if (action === 'cancel_invitation' || action === 'resend_invitation') return { action, id };
  if (action === 'change_role' && validRole) return { action, id, role };
  if (action === 'set_access' && typeof isActive === 'boolean') return { action, id, isActive };
  throw new TeamError(400, 'Enter a valid team action.');
}

function throwTeamDatabaseError(error: { code: string; message: string }): never {
  if (/^PT(400|403|404|409)$/.test(error.code)) {
    throw new TeamError(Number(error.code.slice(2)), error.message);
  }
  throw error;
}

Deno.serve(teamEndpoint(async (request, { admin, propertyId, actorId, permissions }) => {
  const change = parseAction(await request.json().catch(() => null));
  if (!permissions.includes(teamActionPermissions[change.action])) {
    throw new TeamError(403, 'You don’t have permission to change team access.');
  }

  if (change.action === 'save_staff_role') {
    const { data, error } = await admin.rpc('save_staff_role', {
      p_property_id: propertyId,
      p_actor_id: actorId,
      p_role: change.targetRole,
      p_label: change.label,
      p_permissions: change.permissions,
      p_version: change.version,
    }).single<StaffRoleDefinition>();
    if (error) throwTeamDatabaseError(error);
    return { role: data };
  }

  if ('role' in change) {
    const { data: role, error } = await admin.from('staff_roles').select('role')
      .eq('property_id', propertyId).eq('role', change.role).maybeSingle();
    if (error) throw error;
    if (!role) throw new TeamError(400, 'Choose a role for this resort.');
  }

  if (change.action === 'send_invitation' || change.action === 'resend_invitation') {
    const members = await readRoster(admin, propertyId);
    let email: string;
    if (change.action === 'resend_invitation') {
      // Never create a replacement from a stale pending-list action.
      const { data: pending, error } = await admin.from('pending_staff_invitations')
        .select('email, status').eq('property_id', propertyId).eq('id', change.id).maybeSingle();
      if (error) throw error;
      if (!pending) throw new TeamError(409, 'This invitation is no longer pending.');
      if (pending.status === 'setup_started') throw new TeamError(409, 'Account setup has already started.');
      email = pending.email;
    } else {
      email = change.email;
    }
    if (members.some((member) => member.email?.trim().toLowerCase() === email)) {
      throw new TeamError(409, 'This email already belongs to a team member.');
    }

    if (change.action === 'send_invitation') {
      const { error } = await admin.rpc('update_team', {
        p_property_id: propertyId,
        p_actor_id: actorId,
        p_action: 'save_invitation',
        p_email: email,
        p_role: change.role,
      });
      if (error?.code === 'PT409') throw new TeamError(409, 'Check Pending invitations for this email.');
      if (error) throwTeamDatabaseError(error);
    } else {
      const { error } = await admin.from('staff_access_audit').insert({
        property_id: propertyId, actor_user_id: actorId, target_id: change.id,
        action: 'save_invitation', after_state: { event: 'resend_requested' },
      });
      if (error) throw error;
    }

    const { error } = await admin.auth.admin.inviteUserByEmail(email);
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      throw new TeamError(409, 'An account already uses this email address.');
    }
    if (error?.code === 'validation_failed' || error?.code === 'email_address_invalid') {
      throw new TeamError(400, 'Check the email address before trying again.');
    }
    if (error?.status === 429) throw new TeamError(429, 'Wait a moment before sending another invitation.');
    if (error) {
      console.error('Staff invitation delivery failed', { code: error.code, status: error.status });
      throw new TeamError(502, 'The invitation email could not be sent. Try again from Pending invitations.');
    }
    return { ok: true };
  }

  const { error } = await admin.rpc('update_team', {
    p_property_id: propertyId,
    p_actor_id: actorId,
    p_action: change.action,
    p_target_id: 'id' in change ? change.id : null,
    p_role: 'role' in change ? change.role : null,
    p_active: 'isActive' in change ? change.isActive : null,
  });
  if (error) throwTeamDatabaseError(error);
  return { ok: true };
}));
