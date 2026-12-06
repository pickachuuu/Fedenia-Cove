export type { StaffRole, Team, TeamAction, TeamInvitation, TeamMember } from '../../../../../supabase/functions/_shared/team-types';

export const staffRoleLabels = {
  resort_admin: 'Resort Admin',
  reservations_staff: 'Reservations Staff',
} as const;
