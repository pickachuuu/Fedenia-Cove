import { readAll, readRoster, teamEndpoint } from '../_shared/team.ts';
import type { TeamInvitation } from '../_shared/team-types.ts';

type InvitationRow = Omit<TeamInvitation, 'createdAt'> & { created_at: string };

Deno.serve(teamEndpoint(async (_request, { admin, propertyId }) => {
  const [members, invitations] = await Promise.all([
    readRoster(admin, propertyId),
    readAll<InvitationRow>((from, to) => admin.from('staff_invitations')
      .select('id, email, role, status, created_at').eq('property_id', propertyId)
      .order('created_at', { ascending: false }).order('id').range(from, to)),
  ]);
  return {
    members,
    invitations: invitations.map(({ created_at, ...invitation }) => ({ ...invitation, createdAt: created_at })),
  };
}));
