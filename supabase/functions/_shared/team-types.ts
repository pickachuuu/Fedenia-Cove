export type StaffRole = 'resort_admin' | 'reservations_staff';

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

export type Team = { members: TeamMember[]; invitations: TeamInvitation[] };

export type TeamAction =
  | { action: 'save_invitation'; email: string; role: StaffRole }
  | { action: 'cancel_invitation'; id: string }
  | { action: 'change_role'; id: string; role: StaffRole }
  | { action: 'set_access'; id: string; isActive: boolean };
