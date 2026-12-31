import { termsText } from './rates.ts';
import type { TemplateKind } from './email-templates.ts';
import { z } from 'zod';
import {
  extrasSummary, accommodationGroups, accommodationSummary, amountReceived, formatArrivalTime, formatDate, formatMoney, overnight, type Reservation,
} from './preview-data.ts';

export type Communication = {
  rooms?: ReturnType<typeof accommodationGroups>;
  id: string;
  guestId: string;
  reference: string;
  actor: string;
  at: string;
  kind?: TemplateKind;
  delivery?: 'delayed' | 'delivered' | 'bounced' | 'failed' | 'suppressed';
  deliveryAt?: string;
  origin: 'automatic' | 'manual';
  status: 'simulated' | 'skipped' | 'failed' | 'pending' | 'accepted' | 'unknown';
  testRecipient?: string;
  providerId?: string;
  reason?: string;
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
    return 'Add a valid email to the reservation to prepare a confirmation.';
  }
}

// Keep exactly the guest-facing text for each attempt, independent of subsequent edits.
function stayDetails(reservation: Reservation) {
  const { arrival, departure, schedule = overnight, partySize, total } = reservation;
  return {
    Accommodation: accommodationSummary(reservation),
    Guests: String(partySize),
    Extras: extrasSummary(reservation),
    Arrival: formatDate(arrival) + ' at ' + formatArrivalTime(schedule.start),
    Departure: formatDate(departure) + ' at ' + formatArrivalTime(schedule.end),
    Total: formatMoney(total),
  };
}

// Keep this section identical in every new stay email and in its saved plain-text copy.
export function bookingDetails(reservation: Reservation, original = false) {
  const details = stayDetails(reservation);
  return [
    'Booking reference: ' + reservation.reference,
    'Accommodation: ' + details.Accommodation,
    'Guests: ' + details.Guests,
    (original ? 'Original arrival: ' : 'Arrival: ') + details.Arrival,
    (original ? 'Original departure: ' : 'Departure: ') + details.Departure,
    ...(!original && reservation.schedule?.kind === 'day' && reservation.expectedArrivalMinutes != null
      ? ['Expected arrival: ' + formatArrivalTime(reservation.expectedArrivalMinutes)] : []),
  ].join('\n');
}

export function confirmationContent(reservation: Reservation, changes?: string[]) {
  const { guest, reference, total } = reservation;
  const paid = amountReceived(reservation);
  return {
    rooms: reservation.wholeResort ? undefined : accommodationGroups(reservation.units),
    recipient: guest.email.trim(),
    subject: (changes ? 'Booking update' : 'Booking confirmation') + ' · ' + reference,
    body: [
      `Maayong adlaw, ${guest.name}!`,
      changes ? 'Your reservation at Fedenia Cove is still confirmed. Here’s what changed:\n' + changes.join('\n')
        : 'Your reservation at Fedenia Cove is confirmed.',
      bookingDetails(reservation),
      [
        `Total: ${formatMoney(total)}`,
        `Paid: ${formatMoney(paid)}`,
        paid > total ? `Overpayment: ${formatMoney(paid - total)}` : `Balance: ${formatMoney(total - paid)}`,
      ].join('\n'),
      ...(reservation.adjustments ?? []).map(item => item.label + ' · ' + item.quantity + ' × ' + formatMoney(item.amount) + ' = ' + formatMoney(item.total)),
      ...(reservation.source==='website' ? ['Manage Booking on the resort website using your booking reference and email.'] : []),
      ...(reservation.terms ? [termsText(reservation.terms, reservation.wholeResort, reservation.arrival === reservation.departure)] : []),
      'Thank you for choosing Fedenia Cove.',
    ].join('\n\n'),
  };
}

export function bookingCancellation(reservation: Reservation, actor: string): Communication {
  if (!reservation.guestId || reservation.status !== 'cancelled') throw new Error('Expected a cancelled booking.');
  const { guest, guestId, reference } = reservation;
  const recipient = guest.email.trim();
  const attempt = {
    id: crypto.randomUUID(), guestId, reference, actor, at: new Date().toISOString(),
    kind: 'cancellation', origin: 'automatic', recipient, subject: 'Booking cancellation · ' + reference,
  } as const;
  try {
    const body = [
      `Maayong adlaw, ${guest.name}!`,
      'Your reservation at Fedenia Cove has been cancelled.',
      bookingDetails(reservation, true),
      'If you have questions about this cancellation, please contact Fedenia Cove and include your booking reference.',
    ].join('\n\n');
    return { ...attempt, rooms: reservation.wholeResort ? undefined : accommodationGroups(reservation.units), body, status: address.safeParse(recipient).success ? 'simulated' : 'skipped' };
  } catch {
    return { ...attempt, status: 'failed', body: 'Could not generate the cancellation preview.' };
  }
}

export function makeConfirmation(reservation: Reservation, actor: string, origin: Communication['origin'], id: string): Communication {
  return makeMessage(reservation, actor, origin, id);
}

export function bookingUpdate(previous: Reservation, current: Reservation, actor: string) {
  if (previous.status !== 'confirmed' || current.status !== 'confirmed' || current.checkedOutAt) return;
  if (previous === current) return;
  return makeMessage(current, actor, 'automatic', crypto.randomUUID(), previous);
}

function changedDetails(previous: Reservation, current: Reservation) {
  const before = stayDetails(previous);
  const after = stayDetails(current);
  return (Object.keys(after) as (keyof typeof after)[])
    .filter(key => before[key] !== after[key])
    .map(key => key + ': ' + before[key] + ' → ' + after[key]);
}

function makeMessage(reservation: Reservation, actor: string, origin: Communication['origin'], id: string): Communication;
function makeMessage(reservation: Reservation, actor: string, origin: Communication['origin'], id: string, previous: Reservation): Communication | undefined;
function makeMessage(reservation: Reservation, actor: string, origin: Communication['origin'], id: string, previous?: Reservation): Communication | undefined {
  if (!reservation.guestId) throw new Error('A linked guest is required for a confirmation.');
  const kind = previous ? 'update' : 'confirmation';
  const attempt = { id, guestId: reservation.guestId, reference: reservation.reference, actor, origin, at: new Date().toISOString() };
  try {
    const changes = previous && changedDetails(previous, reservation);
    if (changes?.length === 0) return;
    return { ...attempt, kind, status: confirmationError(reservation) ? 'skipped' : 'simulated', ...confirmationContent(reservation, changes) };
  } catch {
    // A rendering failure must not undo a successful reservation or expose an internal error to staff.
    return { ...attempt, kind, status: 'failed', recipient: reservation.guest.email,
      subject: (previous ? 'Booking update' : 'Booking confirmation') + ' · ' + reservation.reference,
      body: 'Could not generate the email preview.' };
  }
}
