import type { Reservation } from './preview-data.ts';

type ReservationNotificationKind = 'request' | 'created' | 'changed' | 'deposit_received' | 'balance_paid' | 'cancelled' | 'no_show' | 'hold_expired';
export type ReservationNotificationEvent = { kind: ReservationNotificationKind; at: string };

export type ReservationNotification = {
  id: string;
  reference: string;
  guestName: string;
  title: string;
  at: string;
  read: boolean;
};

const titles: Record<ReservationNotificationKind, string> = {
  request:'Guest request updated',
  created: 'New reservation',
  changed: 'Stay details changed',
  deposit_received: 'Deposit received',
  balance_paid: 'Balance paid',
  cancelled: 'Reservation cancelled',
  no_show: 'Guest marked as no-show',
  hold_expired: 'Booking hold expired',
};

export function reservationNotification(
  reservation: Reservation,
  { kind, at }: ReservationNotificationEvent,
  id: string = crypto.randomUUID(),
): ReservationNotification {
  return {
    id,
    reference: reservation.reference,
    guestName: reservation.guest.name,
    title: kind === 'created' && reservation.source === 'website' ? 'New website booking' : titles[kind],
    at,
    read: false,
  };
}

export function sampleReservationNotifications(reservations: Reservation[]): ReservationNotification[] {
  const websiteBookings = reservations.filter(({ source }) => source === 'website').slice(0, 2);
  return websiteBookings.flatMap((reservation) => {
    const created = reservation.activity.at(-1);
    return created ? [reservationNotification(reservation, { kind: 'created', at: created.at },
      `example:${reservation.reference}`)] : [];
  }).sort((first, second) => second.at.localeCompare(first.at));
}
