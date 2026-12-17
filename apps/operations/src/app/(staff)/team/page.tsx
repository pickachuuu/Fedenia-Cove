import { Metric, StaffMetrics } from '../staff-metrics';
import { Suspense } from 'react';
import StaffLoading from '../staff-loading';
import type { Metadata } from 'next';
import { invokeTeam } from '../../../features/team/team-api';
import type { Team } from '../../../features/team/types';
import { previewId, temporaryWorkspace } from '../../../lib/temporary-workspace';
import { requireStaffPage } from '../../../lib/require-staff-session';
import { staffRoleLabels } from '../../../lib/staff-permissions';
import page from '../staff-page.module.css';
import { EmployeesTable } from './employees-table';
import { InviteStaffTile } from './invite-staff-tile';
import { PendingInvitationsTile } from './pending-invitations-tile';
import { StaffRoleControls } from './staff-role-controls';
import styles from './team-layout.module.css';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage() {
  const session = await requireStaffPage('/team');
  return (
    <Suspense fallback={<StaffLoading />}>
      <TeamData session={session} />
    </Suspense>
  );
}

async function TeamData({ session }: { session: Awaited<ReturnType<typeof requireStaffPage>> }) {
  const canCreateStaff = session.permissions.includes('team.create_staff');
  const canManageRoles = session.permissions.includes('team.manage_roles');
  const showInviteTile = canCreateStaff || canManageRoles;
  const preview = await previewId();
  const result = preview
    ? { data: { members: [], invitations: temporaryWorkspace(preview, session.actor).invitations, roles: undefined } }
    : await invokeTeam<Team>('team-list');
  const team = 'data' in result ? result.data : null;
  const error = 'error' in result ? result.error : undefined;
  const active = team?.members.filter((member) => member.isActive).length ?? 0;
  const roles = team?.roles;
  const inviteRoles = roles ?? Object.entries(staffRoleLabels).map(([role, label]) => ({ role, label }));

  return (
    <section className={page.page} aria-labelledby="team-heading">
      <div className={styles.summary}>
        <h1 id="team-heading" className={page.title}>Team</h1>
        {team && (
          <StaffMetrics label="Staff access">
            <Metric label="Staff accounts" icon="staff" value={team.members.length} />
            <Metric label="Active staff" icon="service" value={active} />
            <Metric label="Inactive staff" icon="out" value={team.members.length - active} />
            <Metric label="Pending invitations" icon="clock" value={team.invitations.length} />
          </StaffMetrics>
        )}
      </div>

      <div className={`${page.grid} ${styles.board}`} data-has-invite={showInviteTile || undefined}>
        <EmployeesTable members={team?.members ?? []} roles={inviteRoles} error={error} />
        {showInviteTile ? (
          <InviteStaffTile preview={preview} roles={inviteRoles} canCreateStaff={canCreateStaff}>
            {canManageRoles && !preview ? (
              <StaffRoleControls roles={roles ?? []} members={team?.members ?? []} unavailable={!roles?.length} />
            ) : null}
          </InviteStaffTile>
        ) : null}
        <PendingInvitationsTile
          canRevoke={session.permissions.includes('team.manage_access')}
          preview={preview}
          canResend={canCreateStaff && !preview}
          invitations={team?.invitations ?? []} roles={inviteRoles} unavailable={Boolean(error)}
        />
      </div>
    </section>
  );
}
