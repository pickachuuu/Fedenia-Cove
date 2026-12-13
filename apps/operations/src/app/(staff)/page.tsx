import type { Metadata } from 'next';
import { invokeTeam } from '../../features/team/team-api';
import type { Team } from '../../features/team/types';
import { requireStaffPage } from '../../lib/require-staff-session';
import { DashboardLayout } from './dashboard-layout';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const session = await requireStaffPage('/');
  const result = session.permissions.includes('team.view') ? await invokeTeam<Team>('team-list') : null;
  const team = result && 'data' in result ? result.data : null;
  const active = team?.members.filter((member) => member.isActive).length ?? 0;
  const access = team ? {
    active,
    inactive: team.members.length - active,
    pending: team.invitations.length,
  } : null;

  return <DashboardLayout access={access} />;
}
