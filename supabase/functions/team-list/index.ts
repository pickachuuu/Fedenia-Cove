import { readAll, readRoster, teamEndpoint } from '../_shared/team.ts';
import type { StaffRoleDefinition } from '../_shared/staff-permissions.ts';
import type { TeamInvitation } from '../_shared/team-types.ts';

type InvitationRow = Omit<TeamInvitation, 'createdAt'> & { created_at: string };

Deno.serve(teamEndpoint(async (_request, { admin, propertyId }) => {
  const [members, invitations, roles] = await Promise.all([
    readRoster(admin, propertyId),
    readAll<InvitationRow>((from, to) => admin.from('staff_invitations')
      .select('id, email, role, status, created_at').eq('property_id', propertyId)
      .order('created_at', { ascending: false }).order('id').range(from, to)),
    readAll<StaffRoleDefinition>((from, to) => admin.from('staff_roles')
      .select('role, label, permissions, version').eq('property_id', propertyId).order('label').order('role').range(from, to)),
  ]);
  return {
    members,
    roles,
    invitations: invitations.map(({ created_at, ...invitation }) => ({ ...invitation, createdAt: created_at })),
  };
}));
