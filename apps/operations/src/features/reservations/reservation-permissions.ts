import type { StaffPermission } from '../../lib/staff-permissions';
import type { ReservationException, StayAction } from './preview-data';

export type ReservationOperationAction = 'edit' | 'payment' | StayAction | ReservationException;

const reservationActionPermissions = {
  edit: 'reservations.edit',
  payment: 'reservations.record_payment',
  'check-in': 'reservations.check_in',
  'check-out': 'reservations.check_out',
  cancel: 'reservations.cancel',
  'no-show': 'reservations.mark_no_show',
  'undo-check-in': 'reservations.undo_check_in',
} as const satisfies Record<ReservationOperationAction, StaffPermission>;

export function canPerformReservationAction(permissions: readonly StaffPermission[], action: ReservationOperationAction) {
  return permissions.includes('reservations.view') && permissions.includes(reservationActionPermissions[action]);
}
