import { useState } from 'react';
import { useStore } from 'zustand';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { ends, refundableAmount, type Reservation } from './preview-data';
import { ReservationDialog } from './reservation-dialog';
import { PaymentDialog, ReservationExceptionDialog, StayActionDialog } from './reservation-operation-dialogs';
import { canPerformReservationAction, type ReservationOperationAction } from './reservation-permissions';
import { useReservationPreview } from './reservation-preview';

export type { ReservationOperationAction } from './reservation-permissions';

const exceptionNotices = {
  cancel: 'Preview reservation cancelled',
  'no-show': 'Preview no-show recorded',
  'undo-check-in': 'Preview check-in undone',
};

export function ReservationOperation({ action, reservation, reservations, propertyDate, onClose, commit }: {
  action: ReservationOperationAction;
  reservation: Reservation;
  reservations: Reservation[];
  propertyDate: string;
  onClose(): void;
  commit(change: () => Promise<string | undefined>, notice: string): Promise<string | undefined>;
}) {
  const { workspace, save: send } = useReservationPreview();
  const [save] = useState(() => send);
  const policy = useStore(workspace, state => state.policy);
  const rooms = useStore(workspace, (state) => state.rooms);
  const permissions = useStaffPermissions();
  if (!canPerformReservationAction(permissions, action)) return null;
  const { reference } = reservation;

  if (action === 'edit') {
    return (
      <ReservationDialog policy={policy} rooms={rooms} reservation={reservation} propertyDate={propertyDate} reservations={reservations} onCancel={onClose}
        onSave={(draft) => commit(() => save({ kind: 'edit', reference, draft }),
          reservation.checkedInAt && ends(draft) > ends(reservation)
            ? 'Extension submitted. Check Requests for payment holds.' : 'Preview reservation updated')} />
    );
  }

  if (action === 'payment') {
    const refund = refundableAmount(reservation) > 0;
    return (
      <PaymentDialog refund={refund} reservation={reservation} onClose={onClose}
        onSave={(amount, paymentReference) => commit(
          () => save({ kind: refund ? 'refund' : 'payment', reference, payment: { amount, reference: paymentReference } }), refund ? 'Manual refund recorded' : 'Preview payment recorded',
        )} />
    );
  }

  if (action === 'check-in' || action === 'check-out') {
    const canRecordPayment = canPerformReservationAction(permissions, 'payment');
    return (
      <StayActionDialog reservation={reservation} action={action} onClose={onClose} canRecordPayment={canRecordPayment}
        onConfirm={async (payment) => {
          if (payment && !canRecordPayment) return 'You don’t have permission to record payments.';
          return commit(
            () => save({ kind: action, reference, payment }),
            action === 'check-in' ? 'Preview check-in recorded' : 'Preview checkout recorded',
          );
        }} />
    );
  }

  return (
    <ReservationExceptionDialog reservation={reservation} action={action} onClose={onClose}
      onConfirm={(cancellationReason) => commit(() => save({ kind: action, reference, cancellationReason }), exceptionNotices[action])} />
  );
}
