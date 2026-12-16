'use server';

import { revalidatePath } from 'next/cache';
import { logTemporary, previewId, temporaryWorkspace } from '../../lib/temporary-workspace';
import { requireStaffSession } from '../../lib/require-staff-session';
import { isBuiltInStaffRole, type StaffRoleDefinition } from '../../lib/staff-permissions';
import { invokeTeam } from './team-api';
import { teamActionPermissions, type TeamAction } from './types';

type SaveRole = Extract<TeamAction, { action: 'save_staff_role' }>;

async function commitTeam<T>(change: TeamAction, expectedPreview: string | null = null): Promise<{ data: T } | { error: string } | { temporary: true }> {
  const id = await previewId();
  if (id !== expectedPreview) return { error: 'Workspace changed. Reload before continuing.' };
  const session = await requireStaffSession();
  if (!session.permissions.includes('team.view') || !Object.hasOwn(teamActionPermissions, change?.action ?? '') ||
    !session.permissions.includes(teamActionPermissions[change.action])) {
    return { error: 'You don’t have permission to change team access.' };
  }

  if (id) {
    const preview = temporaryWorkspace(id, session.actor);
    if (change.action === 'send_invitation') {
      const email = change.email.trim().toLowerCase();
      if (!isBuiltInStaffRole(change.role) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { error: 'Choose a valid role and email address.' };
      }
      if (preview.invitations.some((invite) => invite.email === email)) return { error: 'This invitation is already pending.' };
      logTemporary(preview, session.actor, [{ module: 'team', action: 'Created invitation', target: email, details: [] }]);
      preview.invitations.unshift({
        id: crypto.randomUUID(), email, role: change.role, status: 'not_sent', createdAt: new Date().toISOString(), sentAt: null,
      });
    } else if (change.action === 'cancel_invitation') {
      const invitation = preview.invitations.find(item => item.id === change.id);
      if (!invitation) return { error: 'Invitation no longer pending.' };
      logTemporary(preview, session.actor, [{ module: 'team', action: 'Revoked invitation', target: invitation.email, details: [] }]);
      preview.invitations = preview.invitations.filter((invite) => invite.id !== change.id);
    } else {
      return { error: 'Staff access changes are unavailable in the temporary workspace.' };
    }
    revalidatePath('/team');
    return { temporary: true };
  }

  const result = await invokeTeam<T>('team-update', change);
  // Failed sends may leave a record, and another admin may have acted on an invitation.
  if ('data' in result || change.action.endsWith('_invitation')) revalidatePath('/team');
  return result;
}

export async function updateTeam(change: Exclude<TeamAction, SaveRole>, preview: string | null = null): Promise<string | null> {
  const result = await commitTeam<{ ok: true }>(change, preview);
  if (!('error' in result)) return null;
  // Older Team deployments treat new invite requests as record updates.
  if (change.action === 'send_invitation' && result.error === 'Choose a valid team record.') {
    return 'Staff invitations are unavailable until the Team backend is updated.';
  }
  return result.error;
}

export async function saveTeamRole(change: Omit<SaveRole, 'action'>) {
  const result = await commitTeam<{ role: StaffRoleDefinition }>({ ...change, action: 'save_staff_role' });
  return 'temporary' in result ? { error: 'Cannot save temporary roles.' } : result;
}
