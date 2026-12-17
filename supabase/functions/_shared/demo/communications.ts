import { z } from 'zod';
import {
  accommodationSummary, amountReceived, formatArrivalTime, formatDate, formatMoney, overnight, type Reservation,
} from './preview-data.ts';

export type Communication = {
  id: string;
  guestId: string;
  reference: string;
  actor: string;
  at: string;
  origin: 'automatic' | 'manual';
  status: 'simulated' | 'skipped' | 'failed';
  recipient: string;
  subject: string;
  body: string;
};

const address = z.email();

export function confirmationError(reservation: Reservation) {
  if (reservation.status !== 'confirmed' || reservation.checkedOutAt) {
    return 'Only confirmed reservations before checkout can receive a confirmation.';
  }
  if (!address.safeParse(reservation.guest.email.trim()).success) {
    return 'Add a valid email to the reservation to simulate a confirmation.';
  }
}

// Keep exactly the guest-facing text for each attempt, independent of subsequent edits.
export function confirmationContent(reservation: Reservation) {
  const { guest, reference, arrival, departure, schedule = overnight, partySize, total } = reservation;
  const paid = amountReceived(reservation);
  return {
    recipient: guest.email.trim(),
    subject: `Booking confirmation · ${reference}`,
    body: [
      `Maayong adlaw, ${guest.name}!`,
      'Your reservation at Fedenia Cove is confirmed.',
      [
        `Booking reference: ${reference}`,
        `Accommodation: ${accommodationSummary(reservation)}`,
        `Guests: ${partySize}`,
        `Arrival: ${formatDate(arrival)} at ${formatArrivalTime(schedule.start)}`,
        `Departure: ${formatDate(departure)} at ${formatArrivalTime(schedule.end)}`,
      ].join('\n'),
      [
        `Total: ${formatMoney(total)}`,
        `Paid: ${formatMoney(paid)}`,
        paid > total ? `Overpayment: ${formatMoney(paid - total)}` : `Balance: ${formatMoney(total - paid)}`,
      ].join('\n'),
      'Thank you for choosing Fedenia Cove.',
    ].join('\n\n'),
  };
}

export function makeConfirmation(reservation: Reservation, actor: string, origin: Communication['origin'], id: string): Communication {
  if (!reservation.guestId) throw new Error('A linked guest is required for a confirmation.');
  const attempt = { id, guestId: reservation.guestId, reference: reservation.reference, actor, origin, at: new Date().toISOString() };
  try {
    return { ...attempt, status: confirmationError(reservation) ? 'skipped' : 'simulated', ...confirmationContent(reservation) };
  } catch {
    // A rendering failure must not undo a successful reservation or expose an internal error to staff.
    return { ...attempt, status: 'failed', recipient: reservation.guest.email,
      subject: 'Booking confirmation · ' + reservation.reference, body: 'Could not generate the confirmation preview.' };
  }
}
