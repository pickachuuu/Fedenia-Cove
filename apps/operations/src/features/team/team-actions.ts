'use server';

import { revalidatePath } from 'next/cache';
import { requireStaffSession } from '../../lib/require-staff-session';
import type { StaffRoleDefinition } from '../../lib/staff-permissions';
import { invokeTeam } from './team-api';
import { teamActionPermissions, type TeamAction } from './types';

type SaveRole = Extract<TeamAction, { action: 'save_staff_role' }>;

async function commitTeam<T>(change: TeamAction) {
  const session = await requireStaffSession();
  if (!session.permissions.includes('team.view') || !Object.hasOwn(teamActionPermissions, change?.action ?? '') ||
    !session.permissions.includes(teamActionPermissions[change.action])) {
    return { error: 'You don’t have permission to change team access.' };
  }

  const result = await invokeTeam<T>('team-update', change);
  // Sending can leave a pending record when the mail provider rejects the request.
  if ('data' in result || change.action === 'send_invitation') revalidatePath('/team');
  return result;
}

export async function updateTeam(change: Exclude<TeamAction, SaveRole>): Promise<string | null> {
  const result = await commitTeam<{ ok: true }>(change);
  if (!('error' in result)) return null;
  // Older Team deployments treat new invite requests as record updates.
  if (change.action === 'send_invitation' && result.error === 'Choose a valid team record.') {
    return 'Staff invitations are unavailable until the Team backend is updated.';
  }
  return result.error;
}

export async function saveTeamRole(change: Omit<SaveRole, 'action'>) {
  return commitTeam<{ role: StaffRoleDefinition }>({ ...change, action: 'save_staff_role' });
}
