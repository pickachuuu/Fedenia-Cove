import { isEditableStaffPermission, isStaffRole, type StaffRoleDefinition } from '../_shared/staff-permissions.ts';
import { readRoster, TeamError, teamEndpoint, uuidPattern } from '../_shared/team.ts';
import { staffPasswordMinLength, teamActionPermissions, type TeamAction } from '../_shared/team-types.ts';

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

  if (action === 'save_invitation' || action === 'create_staff_account') {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new TeamError(400, 'Enter a valid email address.');
    }
    if (!validRole) throw new TeamError(400, 'Choose a valid staff role.');
    if (action === 'save_invitation') return { action, email, role };

    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const { password } = input;
    if (!name || name.length > 120) throw new TeamError(400, 'Enter a full name of up to 120 characters.');
    if (typeof password !== 'string' || password.length < staffPasswordMinLength || !password.trim()) {
      throw new TeamError(400, `Use a password of at least ${staffPasswordMinLength} characters.`);
    }
    if (new TextEncoder().encode(password).length > 72) {
      throw new TeamError(400, 'Use a shorter password. The limit is 72 bytes.');
    }
    return { action, name, email, role, password };
  }
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new TeamError(400, 'Choose a valid team record.');
  }
  if (action === 'cancel_invitation') return { action, id };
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

  if (change.action === 'create_staff_account') {
    const { error: accessError } = await admin.rpc('authorize_staff_account_creation', {
      p_property_id: propertyId,
      p_actor_id: actorId,
    });
    if (accessError?.code === 'PT403') throw new TeamError(403, 'Resort Admin access is required.');
    if (accessError) throw accessError;

    const { error } = await admin.auth.admin.createUser({
      email: change.email,
      password: change.password,
      email_confirm: true,
      user_metadata: { full_name: change.name },
      app_metadata: {
        operations_staff_creation: { property_id: propertyId, actor_id: actorId, role: change.role },
      },
    });
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      throw new TeamError(409, 'An account already uses this email address.');
    }
    if (error?.code === 'weak_password') {
      throw new TeamError(400, 'Choose a stronger password for this staff account.');
    }
    if (error?.code === 'validation_failed' || error?.code === 'email_address_invalid') {
      throw new TeamError(400, 'Check the email address and password before trying again.');
    }
    if (error) throw error;
    return { ok: true };
  }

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
  if (error) throwTeamDatabaseError(error);
  return { ok: true };
}));
