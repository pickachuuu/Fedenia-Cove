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
  status: 'unsent' | 'cancelled';
  createdAt: string;
};

export type Team = { members: TeamMember[]; invitations: TeamInvitation[]; roles: StaffRoleDefinition[] };

export type TeamAction =
  | { action: 'create_staff_account'; name: string; email: string; role: StaffRole; password: string }
  | { action: 'save_invitation'; email: string; role: StaffRole }
  | { action: 'cancel_invitation'; id: string }
  | { action: 'change_role'; id: string; role: StaffRole }
  | { action: 'set_access'; id: string; isActive: boolean }
  | { action: 'save_staff_role'; targetRole: StaffRole | null; label: string; permissions: EditableStaffPermission[]; version: number | null };

export const teamActionPermissions = {
  create_staff_account: 'team.create_staff',
  save_invitation: 'team.create_staff',
  cancel_invitation: 'team.manage_access',
  change_role: 'team.manage_access',
  set_access: 'team.manage_access',
  save_staff_role: 'team.manage_roles',
} as const satisfies Record<TeamAction['action'], StaffPermission>;
