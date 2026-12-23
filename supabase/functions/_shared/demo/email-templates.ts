import { z } from 'zod';
import { bookingCancellation, bookingUpdate, makeConfirmation, type Communication } from './communications.ts';
import { emailCover } from './email-covers.ts';
import { accommodationGroups, type AccommodationType, accommodationSummary, addDays, depositSummary, formatArrivalTime, formatDate, formatMoney,
  formatStayEvent, nights, ratesFor, overnight, sampleReservations, type Reservation } from './preview-data.ts';

export const scheduleKinds = ['pending', 'reminder', 'expired', 'upcoming', 'arrival', 'thanks', 'review'] as const;
export type ScheduledKind = typeof scheduleKinds[number];
export const templateKinds = ['confirmation', 'update', 'cancellation', 'access', ...scheduleKinds, 'payment', 'paymentFailed', 'refund'] as const;
export type TemplateKind = typeof templateKinds[number];
export const templates: Record<TemplateKind, [string, string]> = {
  confirmation: ['Booking confirmation', 'When a reservation is confirmed'],
  update: ['Booking update', 'When a confirmed stay changes'],
  cancellation: ['Booking cancellation', 'When a reservation is cancelled'],
  access: ['Manage your booking', 'When a guest requests a private link · Sample links are inactive'],
  pending: ['Reservation pending', 'After a new booking awaiting a deposit'],
  reminder: ['Payment reminder', 'Within 24 hours of a hold deadline'],
  expired: ['Reservation expired', 'When an unpaid hold expires'],
  upcoming: ['Upcoming stay', 'Two days before arrival at 9 AM'],
  arrival: ['Check-in instructions', 'One day before arrival at 9 AM'],
  thanks: ['Thank you for visiting', 'One hour after checkout'],
  review: ['Share your feedback', 'One day after checkout'],
  payment: ['Payment confirmation', 'Sample only · awaiting payment integration'],
  paymentFailed: ['Payment unsuccessful', 'Sample only · awaiting payment integration'],
  refund: ['Refund confirmation', 'Sample only · awaiting payment integration'],
};

const hour = 3600000;
export function dueEmails(b: Reservation, now: number): ScheduledKind[] {
  if (!b.emailScheduleStartedAt || !b.guestId) return [];
  const age = now - Date.parse(b.emailScheduleStartedAt);
  if (!Number.isFinite(age) || age < 0) return [];
  const deadline = b.holdUntil ? Date.parse(b.holdUntil) : Infinity;
  if (b.status === 'pending' || b.status === 'expired') {
    if (deadline <= now) return now - deadline < 24 * hour ? ['expired'] : [];
    if (b.status === 'expired' || !depositSummary(b).due) return [];
    if (age < hour) return ['pending'];
    return deadline - now <= 24 * hour ? ['reminder'] : [];
  }
  if (b.status !== 'confirmed') return [];
  if (b.checkedOutAt) {
    const elapsed = now - Date.parse(b.checkedOutAt);
    if (elapsed >= 24 * hour && elapsed < 48 * hour) return ['review'];
    return elapsed >= hour && elapsed < 24 * hour ? ['thanks'] : [];
  }
  if (b.checkedInAt) return [];
  const arrivalDay = Date.parse(b.arrival + 'T00:00:00+08:00');
  if (now >= arrivalDay) return [];
  if (now >= arrivalDay - 15 * hour) return ['arrival'];
  if (now >= arrivalDay - 39 * hour && now < arrivalDay - 24 * hour) return ['upcoming'];
  return [];
}

type AdditionalKind = Exclude<TemplateKind, 'confirmation' | 'update' | 'cancellation' | 'access'>;
function content(kind: AdditionalKind, b: Reservation) {
  const deadline = b.holdUntil ? 'Hold deadline: ' + formatStayEvent(b.holdUntil) : '';
  const due = 'Deposit remaining: ' + formatMoney(depositSummary(b).due ?? 0);
  const time = formatArrivalTime((b.schedule ?? overnight).start);
  const stay = [accommodationSummary(b), formatDate(b.arrival) + ' at ' + time + ' – ' +
    formatDate(b.departure) + ' at ' + formatArrivalTime((b.schedule ?? overnight).end)];
  const details = ['Booking reference: ' + b.reference, ...stay];
  if (b.schedule?.kind === 'day' && b.expectedArrivalMinutes != null)
    details.push('Expected arrival: ' + formatArrivalTime(b.expectedArrivalMinutes));
  const payment = 'Amount: ' + formatMoney(b.deposit);
  const greeting = 'Maayong adlaw, ' + b.guest.name + '!';
  const message = (intro: string, lines: string[], closing: string) =>
    [greeting, intro, [...details, ...lines].filter(Boolean).join('\n'), closing].join('\n\n');
  switch (kind) {
    case 'pending': return message('Your Fedenia Cove reservation is pending. A deposit is needed to confirm your booking.',
      [due, deadline], 'Please contact Fedenia Cove for payment instructions.');
    case 'reminder': return message('Your reservation is still pending. Please arrange your deposit before the hold expires.',
      [due, deadline], 'If you have already paid, please contact us with your booking reference before making another payment.');
    case 'expired': return message('Your reservation hold has expired. The accommodation is no longer reserved for you.',
      [deadline], 'Please contact us to check availability before making any payment.');
    case 'upcoming': return message('We look forward to welcoming you to Fedenia Cove in two days.',
      ['Guests: ' + b.partySize], 'Please review your stay details and contact us if anything has changed.');
    case 'arrival': return message(b.schedule?.kind === 'day'
      ? 'Your visit tomorrow is reserved from ' + time + ' to ' + formatArrivalTime(b.schedule.end) + '.'
      : 'We look forward to seeing you tomorrow. Your scheduled arrival time is ' + time + '.',
      ['Guests: ' + b.partySize], 'Have your booking reference ready when you arrive. If your arrival time changes, please let us know.');
    case 'thanks': return message('Thank you for spending time with us at Fedenia Cove.', [],
      'We hope you enjoyed your visit and look forward to welcoming you back.');
    case 'review': return message('How was your visit to Fedenia Cove?', [],
      'We’d love to hear what you enjoyed and what we could improve. Please share your feedback directly with the resort.');
    case 'payment': return message('We received your deposit for this reservation.', [payment],
      'Please keep this confirmation for your records.');
    case 'paymentFailed': return message('Your payment attempt was unsuccessful.', [payment],
      'If you see a charge, please contact us with your booking reference before trying again.');
    case 'refund': return message('Your refund has been processed.', [payment],
      'Your payment provider determines when the refund appears in your account.');
  }
}

export function scheduledMessage(kind: ScheduledKind, b: Reservation, now: number): Communication {
  if (!b.guestId) throw new Error('Missing guest profile.');
  return {
    rooms: b.wholeResort ? undefined : accommodationGroups(b.units),
    id: crypto.randomUUID(), guestId: b.guestId, reference: b.reference, kind, actor: 'System',
    origin: 'automatic', at: new Date(now).toISOString(), recipient: b.guest.email.trim(),
    status: z.email().safeParse(b.guest.email.trim()).success ? 'simulated' : 'skipped',
    subject: templates[kind][0] + ' · ' + b.reference, body: content(kind, b),
  };
}

export function accessContent(reference: string, link?: string) {
  return {
    kind: 'access' as const,
    subject: templates.access[0] + ' · ' + reference,
    body: [
      'Booking reference: ' + reference,
      'Use this private link to view your reservation or request a change.',
      link ?? 'This sample link is inactive.',
      'Single use · Valid for 15 minutes',
      'Please keep this link private. If you didn’t request it, you can ignore this email.',
    ].join('\n\n'),
  };
}

// Use only fictional fixtures. No guest input or payment identifiers from the browser.
export function sampleEmail(kind: TemplateKind, day: string, id: string, rooms: AccommodationType[] = []): Communication {
  const offset = kind === 'upcoming' ? 2 : kind === 'arrival' ? 1 : kind === 'thanks' || kind === 'review' ? -4 : 7;
  const b = { ...sampleReservations(addDays(day, offset))[0], guestId: 'sample' };
  if (kind === 'access') {
    return { id, guestId: b.guestId, reference: b.reference, actor: 'Template test', origin: 'manual',
      at: new Date().toISOString(), status: 'simulated', recipient: b.guest.email, ...accessContent(b.reference) };
  }
  if (kind === 'confirmation' || kind === 'update') b.source = 'website';
  // Keep the fictional guest and use published overnight rates for the illustrated example.
  const published = rooms.filter(room => emailCover(room) && ratesFor(room).some(rate => rate.kind === 'overnight')).sort((a,b) => a.id.localeCompare(b.id));
  if (published.length) {
    b.units = published.slice(0, 2).map(room => ({
      type: room.id, name: room.name,
      nightlyPrice: ratesFor(room).find(rate => rate.kind === 'overnight')?.price ?? room.nightlyPrice,
    }));
    b.total = b.units.reduce((sum, unit) => sum + unit.nightlyPrice, 0) * nights(b);
    b.deposit = Math.round(b.total / 2);
    b.deposits = [{ ...b.deposits[0], amount: b.deposit }];
  }
  const base = makeConfirmation(b, 'Template test', 'manual', id);
  if (kind === 'confirmation') return base;
  if (kind === 'update') return { ...bookingUpdate(b, { ...b, partySize: 3 }, 'Template test')!, id };
  if (kind === 'cancellation') return { ...bookingCancellation({ ...b, status: 'cancelled' }, 'Template test'), id };
  const sample = { ...b, deposits: [], holdUntil: addDays(day, kind === 'expired' ? -1 : 1) + 'T12:00:00+08:00' };
  return { ...base, kind, subject: templates[kind][0] + ' · ' + b.reference, body: content(kind, sample) };
}
