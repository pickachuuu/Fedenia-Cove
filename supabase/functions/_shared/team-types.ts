import type { EditableStaffPermission, StaffPermission, StaffRole, StaffRoleDefinition } from './staff-permissions.ts';

export type { StaffRole } from './staff-permissions.ts';
export const staffPasswordMinLength = 12;

export type TeamMember = {
  id: string;
  name: string | null;
  email: string | null;
  role: StaffRole;
  isActive: boolean;
};

export type TeamInvitation = {
  id: string;
  email: string;
  role: StaffRole;
  status: 'not_sent' | 'email_sent' | 'setup_started';
  createdAt: string;
  sentAt: string | null;
};

export type Team = { members: TeamMember[]; invitations: TeamInvitation[]; roles: StaffRoleDefinition[] };

export type TeamAction =
  | { action: 'send_invitation'; email: string; role: StaffRole }
  | { action: 'resend_invitation'; id: string }
  | { action: 'cancel_invitation'; id: string }
  | { action: 'change_role'; id: string; role: StaffRole }
  | { action: 'set_access'; id: string; isActive: boolean }
  | { action: 'save_staff_role'; targetRole: StaffRole | null; label: string; permissions: EditableStaffPermission[]; version: number | null };

export const teamActionPermissions = {
  send_invitation: 'team.create_staff',
  resend_invitation: 'team.create_staff',
  cancel_invitation: 'team.manage_access',
  change_role: 'team.manage_access',
  set_access: 'team.manage_access',
  save_staff_role: 'team.manage_roles',
} as const satisfies Record<TeamAction['action'], StaffPermission>;
