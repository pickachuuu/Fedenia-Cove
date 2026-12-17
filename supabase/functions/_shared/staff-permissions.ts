const reservationStaffPermissions = [
  'activity.view_own',
  'dashboard.view',
  'calendar.view',
  'reservations.view',
  'reservations.create',
  'reservations.edit',
  'reservations.cancel',
  'reservations.record_payment',
  'reservations.check_in',
  'reservations.check_out',
  'reservations.mark_no_show',
  'reservations.undo_check_in',
  'guests.view',
  'guests.edit',
  'guests.notes.view',
  'guests.notes.manage',
  'reservations.notes.view',
  'reservations.notes.manage',
  'communications.view',
  'communications.send',
] as const;

const staffPermissions = {
  reservations_staff: reservationStaffPermissions,
  resort_admin: [
    ...reservationStaffPermissions,
    'accommodations.view',
    'team.view',
    'team.create_staff',
    'team.manage_access',
    'team.manage_roles',
    'activity.view_operations', 'activity.view_financial', 'activity.view_security',
  ],
} as const;

export type StaffRole = string;
type BuiltInStaffRole = keyof typeof staffPermissions;

export const staffRoleLabels = {
  resort_admin: 'Resort Admin',
  reservations_staff: 'Reservations Staff',
} as const satisfies Record<BuiltInStaffRole, string>;

export function isBuiltInStaffRole(role: unknown): role is BuiltInStaffRole {
  return typeof role === 'string' && Object.hasOwn(staffPermissions, role);
}

export function isStaffRole(role: unknown): role is StaffRole {
  return isBuiltInStaffRole(role) || typeof role === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(role);
}

export function permissionsForStaffRole(role: BuiltInStaffRole): readonly StaffPermission[] {
  return staffPermissions[role];
}

export const staffPermissionGroups = [
  { label: 'Dashboard', view: { id: 'dashboard.view', label: 'View dashboard' }, actions: [] },
  {
    label: 'Reservations', view: { id: 'reservations.view', label: 'View reservations' },
    actions: [
      { id: 'reservations.create', label: 'Create reservations' },
      { id: 'reservations.edit', label: 'Edit reservations' },
      { id: 'reservations.cancel', label: 'Cancel reservations' },
      { id: 'reservations.record_payment', label: 'Record deposits and payments' },
      { id: 'reservations.check_in', label: 'Check guests in' },
      { id: 'reservations.check_out', label: 'Check guests out' },
      { id: 'reservations.mark_no_show', label: 'Mark no-shows' },
      { id: 'reservations.undo_check_in', label: 'Undo check-in' },
    ],
  },
  {
    label: 'Guests', view: { id: 'guests.view', label: 'View guest profiles' },
    actions: [{ id: 'guests.edit', label: 'Edit guest profiles' }],
  },
  {
    label: 'Guest notes', requires: 'guests.view', view: { id: 'guests.notes.view', label: 'View guest notes' },
    actions: [{ id: 'guests.notes.manage', label: 'Add guest notes' }],
  },
  {
    label: 'Reservation notes', requires: 'reservations.view', view: { id: 'reservations.notes.view', label: 'View reservation notes' },
    actions: [{ id: 'reservations.notes.manage', label: 'Add reservation notes' }],
  },
  {
    label: 'Communication', requires: 'reservations.view', view: { id: 'communications.view', label: 'View communication history' },
    actions: [{ id: 'communications.send', label: 'Resend confirmations' }],
  },
  { label: 'Calendar', view: { id: 'calendar.view', label: 'View calendar' }, actions: [] },
  { label: 'Rooms', view: { id: 'accommodations.view', label: 'View rooms' }, actions: [] },
  {
    label: 'Activity log', view: { id: 'activity.view_own', label: 'View my activity' },
    actions: [
      { id: 'activity.view_operations', label: 'View all reservation, space and resort changes' },
      { id: 'activity.view_financial', label: 'View all payments and stay total changes' },
      { id: 'activity.view_security', label: 'View all staff access changes and sign-ins' },
    ],
  },
  { label: 'Team', view: { id: 'team.view', label: 'View team' }, actions: [] },
] as const;

type PermissionGroup = (typeof staffPermissionGroups)[number];
export type EditableStaffPermission = PermissionGroup['view']['id'] | PermissionGroup['actions'][number]['id'];
export type StaffPermission = EditableStaffPermission | 'team.create_staff' | 'team.manage_access' | 'team.manage_roles';

export type StaffRoleDefinition = {
  role: StaffRole;
  label: string;
  permissions: StaffPermission[];
  version: number;
};

const editablePermissions = new Set<string>(staffPermissionGroups.flatMap(({ view, actions }) => [view.id, ...actions.map(({ id }) => id)]));

export function isEditableStaffPermission(value: unknown): value is EditableStaffPermission {
  return typeof value === 'string' && editablePermissions.has(value);
}
