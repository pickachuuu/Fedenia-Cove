import type { Metadata } from 'next';
import { invokeTeam } from '../../../features/team/team-api';
import type { Team } from '../../../features/team/types';
import { requireStaffPage } from '../../../lib/require-staff-session';
import { staffRoleLabels } from '../../../lib/staff-permissions';
import page from '../staff-page.module.css';
import { StaffTile } from '../staff-tile';
import { InviteStaffTile } from './invite-staff-tile';
import { StaffRoleControls } from './staff-role-controls';
import styles from './team-layout.module.css';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage() {
  const session = await requireStaffPage('/team');
  const canCreateStaff = session.permissions.includes('team.create_staff');
  const canManageRoles = session.permissions.includes('team.manage_roles');
  const showInviteTile = canCreateStaff || canManageRoles;
  const result = showInviteTile ? await invokeTeam<Team>('team-list') : null;
  const team = result && 'data' in result ? result.data : null;
  const roles = team?.roles;
  const inviteRoles = roles ?? Object.entries(staffRoleLabels).map(([role, label]) => ({ role, label }));

  return (
    <section className={page.page} aria-labelledby="team-heading">
      <h1 id="team-heading" className={page.title}>Team</h1>

      <div className={`${page.grid} ${styles.board}`} data-has-invite={showInviteTile || undefined}>
        <StaffTile label="Employees" className={styles.employees} />
        {showInviteTile ? (
          <InviteStaffTile roles={inviteRoles} canCreateStaff={canCreateStaff}>
            {canManageRoles ? (
              <StaffRoleControls roles={roles ?? []} members={team?.members ?? []} unavailable={!roles?.length} />
            ) : null}
          </InviteStaffTile>
        ) : null}
        <StaffTile label="Pending invitations" className={styles.invitations} />
      </div>
    </section>
  );
}
