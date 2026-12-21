import type { StaffPermission } from '../../../../supabase/functions/_shared/staff-permissions';

export {
  isBuiltInStaffRole, isEditableStaffPermission, isStaffRole, permissionsForStaffRole, staffPermissionGroups, staffRoleLabels,
  type EditableStaffPermission, type StaffPermission, type StaffRole, type StaffRoleDefinition,
} from '../../../../supabase/functions/_shared/staff-permissions';

export const staffPagePermissions = {
  '/': 'dashboard.view',
  '/reservations': 'reservations.view',
  '/guests': 'guests.view',  '/calendar': 'calendar.view',
  '/accommodations': 'accommodations.view',
  '/reports': 'reservations.view',
  '/activities': 'accommodations.view',
  '/settings': 'accommodations.view',
  '/team': 'team.view',
  '/activity': 'activity.view_own',
} as const satisfies Record<string, StaffPermission>;
