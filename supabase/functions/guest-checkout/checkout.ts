import { recordRequest, summary } from '../_shared/demo/requests.ts';
import { activityError } from './activities.ts';
import { selectionSchema, visitSchema } from '../_shared/demo/commands.ts';
import { retainRedemption, sameSelection } from '../_shared/demo/commerce.ts';
import { z } from 'zod';
import { listedId, publicId } from '../_shared/demo/guest-catalog.ts';
import { begins, localMinute, validExpectedArrival, matchesRate, sameSchedule, type ResortPolicy, assignLines, quoteStay, ratesFor, readDate, type Reservation, type AccommodationType, type GuestProfile } from '../_shared/demo/preview-data.ts';
import { reservationNotification } from '../_shared/demo/reservation-notifications.ts';
import { makeConfirmation } from '../_shared/demo/communications.ts';

const actor = 'Website demo';
const token = z.uuidv4();
const amount = z.int().positive();
const guest = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  phone: z.string().trim().regex(/^\+?[\d ()-]{7,24}$/).refine(s => s.replace(/\D/g, '').length >= 7),
});
const booking = z.strictObject({
  visit: visitSchema.optional(), expectedArrivalMinutes: z.int().optional(), version: amount.optional(),
  arrival: z.string().refine(readDate), departure: z.string().refine(readDate), partySize: amount,
  lines: z.array(z.strictObject({ id: z.string().max(80), quantity: amount.max(999), nightly: amount,
    start: z.int(), end: z.int() })).min(1).max(999),
  selection:selectionSchema.optional(), total:z.int().nonnegative(), deposit:z.int().nonnegative(),
});
type Booking = z.infer<typeof booking>;
export const command = z.discriminatedUnion('action', [
  booking.extend({ action: z.literal('hold'), token, guest, accepted: z.literal(true), dayVisit: booking.optional() }),
  z.strictObject({ action: z.literal('pay'), token, amount, currency: z.literal('PHP'),
    plan: z.enum(['deposit','full']), outcome: z.enum(['success','declined']) }),
  z.strictObject({ action: z.enum(['cancel','status']), token }),
]);

type Request = z.infer<typeof command>;
type State = { policy?: ResortPolicy; rooms: AccommodationType[]; reservations: Reservation[] };
const conflict = { error: 'The stay has changed. Return to the rooms and check the current price and availability.' };
const expired = { error: 'This hold has ended. Please check availability again.' };

// The public reference alone cannot authorize a payment or release.
export async function referenceFor(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return 'WEB-' + Array.from(new Uint8Array(digest).slice(0,10), b => b.toString(16).padStart(2,'0')).join('').toUpperCase();
}

function receipt(records: Reservation[]) {
  const [stay, visit] = records;
  const review = stay.requests?.find(q => q.type === 'checkout');
  return {
    ...(review?.payment && { paymentReview: {
      amount: review.payment.amount, closed: review.status === 'closed',
    } }),
    reference: stay.reference, visitReference: visit?.reference, status: stay.status, holdUntil: stay.holdUntil,
    total: records.reduce((sum, r) => sum + r.total, 0),
    deposit: records.reduce((sum, r) => sum + r.deposit, 0),
    paid: records.flatMap(r => r.deposits).reduce((sum, p) => sum + p.amount, 0),
  };
}

export function changes(records: Reservation[], action: string, profile?: GuestProfile, author = actor) {
  const reservations = records.map(r => retainRedemption(r));
  const paid = reservations[0].status === 'confirmed';
  return { result: receipt(reservations), changes: {
    reservations, guests: profile ? [profile] : [],
    communications: paid ? reservations.map(r => makeConfirmation(r,author,'automatic',crypto.randomUUID())) : [],
    notifications: reservations.filter(r => r.status !== 'cancelled').map(r => reservationNotification(r,{
      kind: paid ? 'deposit_received' : r.status === 'expired' ? 'hold_expired' : 'created', at:r.activity[0].at,
    })),
    events: reservations.map(r => ({module:paid ? 'payments' : 'reservations', action, target:r.reference, details:[author]})),
  }};
}

// One simulated receipt per checkout, even when it covers two reservations.
// The primary reservation owns the review. Never post this amount as a deposit.
function reviewCheckout(records: Reservation[], amount: number, at: string) {
  const [first, visit] = records;
  const { booking, notification } = recordRequest(first, {
    id: crypto.randomUUID(), type: 'checkout', status: 'payment_review', at,
    reason: '', original: summary(first, 0),
    payment: { id: 'SIM-' + first.reference, amount, until: first.holdUntil ?? first.activity[0]?.at ?? at },
    response: 'The simulated payment arrived after the hold ended. No booking was confirmed.',
  }, actor, at);
  const reservations = visit ? [booking, visit] : [booking];
  const action = 'Flagged late website checkout payment';
  return { result: receipt(reservations), changes: {
    reservations, guests: [], communications: [], notifications: [notification],
    events: [{ module: 'payments', action, target: first.reference,
      details: ['SIM-' + first.reference, ...(visit ? [visit.reference] : [])] }],
  }};
}

// A visit stops accepting payment at its start, an overnight stay at the end of its arrival date.
function paymentCutoff(input: Booking) {
  return Date.parse(input.arrival + 'T00:00:00+08:00') + (input.visit?.start ?? 1440) * 60_000;
}

function createHold(input: Booking, state: State, reference: string, today: string, now: number,
  profile: GuestProfile, holdUntil?: string, companionReference?: string): Reservation | { error: string } {
  const blocked = activityError(state.policy, input.selection);
  if (blocked) return blocked;
  if (input.arrival < today || input.arrival > input.departure || (input.arrival === input.departure) !== !!input.visit) return conflict;
  const quantities: Record<string,number> = {};
  const {start,end} = input.lines[0];
  const stay = { arrival:input.arrival, departure:input.departure, schedule:input.visit ?? {kind:'overnight' as const,start,end} };
  if (input.expectedArrivalMinutes !== undefined && (!input.visit || !validExpectedArrival(input.visit, input.expectedArrivalMinutes)))
    return {error:'Choose an expected arrival within your visit hours.'};
  if (input.visit && (input.visit.kind !== 'day' || begins(stay) <= localMinute(now))) return conflict;
  for (const line of input.lines) {
    const room = state.rooms.find(r => listedId(r) === line.id);
    if (!room?.physical || room.facility || quantities[room.id]) return conflict;
    const rate = ratesFor(room).find(r => matchesRate(r, stay));
    if (!rate || rate.price !== line.nightly) return conflict;
    if (line.start !== stay.schedule.start || line.end !== stay.schedule.end) return {error:'Please book different check-in schedules separately.'};
    quantities[room.id] = line.quantity;
  }
  const bookings = state.reservations.filter(r => !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= now));
  const quote = quoteStay(stay,input.partySize,quantities,bookings,undefined,undefined,state.rooms,state.policy,today,input.selection);
  if ('error' in quote || (input.version ?? 1) !== quote.terms?.version || quote.total !== input.total || quote.deposit !== input.deposit) return conflict;
  const units = assignLines(quote.units,stay,state.rooms,bookings,undefined,{},true);
  if (typeof units === 'string') return conflict;
  const at = new Date(now).toISOString();
  const message = holdUntil ? 'Website checkout started · Held for up to 10 minutes' : 'No payment required · Booking confirmed';
  return { ...stay, ...quote, units, reference, companionReference, guestId:profile.id,
    guest:{ name:profile.name, email:profile.email, phone:profile.phone },
    expectedArrivalMinutes:input.expectedArrivalMinutes, partySize:input.partySize,
    source:'website', createdAt:at, status:holdUntil ? 'pending' : 'confirmed', holdUntil, deposits:[],
    activity:[{actor, at, message: companionReference ? message + ' · Linked booking ' + companionReference : message}] };
}

function matchesHold(input: Booking, r: Reservation) {
  // Compare the original sale, even if the listing has since changed or been withdrawn.
  const lines = new Map(input.lines.map(line => [line.id, {...line}]));
  if (lines.size !== input.lines.length) return false;
  for (const unit of r.units) {
    const line = lines.get(publicId(unit.type));
    if (!line || line.nightly !== (unit.ratePrice ?? unit.nightlyPrice) ||
        line.start !== r.schedule?.start || line.end !== r.schedule.end || --line.quantity < 0) return false;
  }
  if ([...lines.values()].some(line => line.quantity !== 0)) return false;
  return r.arrival === input.arrival && r.departure === input.departure &&
    (input.visit ? sameSchedule(r, { ...input, schedule: input.visit }) : r.schedule?.kind === 'overnight') &&
    (input.version ?? 1) === (r.terms?.version ?? 1) && sameSelection(input.selection, r.selection) &&
    r.expectedArrivalMinutes === input.expectedArrivalMinutes && r.partySize === input.partySize &&
    r.total === input.total && r.deposit === input.deposit;
}

export async function checkout(input: Request, state: State, today: string, now = Date.now()) {
  const reference = await referenceFor(input.token);
  const first = state.reservations.find(item => item.reference === reference);
  const at = new Date(now).toISOString();
  if (!first) {
    if (input.action !== 'hold') return expired;
    const day = input.dayVisit;
    if (day && (input.visit || !day.visit)) return conflict;
    const profile = { ...input.guest, id:crypto.randomUUID(), actor, createdAt:at, updatedAt:at };
    const needsPayment = input.total > 0 || !!day?.total;
    const deadline = Math.min(now + 10 * 60_000, paymentCutoff(input), day ? paymentCutoff(day) : Infinity);
    if (!(deadline > now)) return conflict;
    const holdUntil = needsPayment ? new Date(deadline).toISOString() : undefined;
    const secondRef = day ? await referenceFor(input.token + ':day') : undefined;
    const stay = createHold(input,state,reference,today,now,profile,holdUntil,secondRef);
    if ('error' in stay) return stay;
    const records = [stay];
    if (day && secondRef) {
      if (state.reservations.some(r => r.reference === secondRef)) return conflict;
      // The second assignment sees the first hold, including cleaning time and promotion usage.
      const visit = createHold(day, {...state, reservations:[...state.reservations, retainRedemption(stay)]},
        secondRef, today, now, profile, holdUntil, reference);
      if ('error' in visit) return visit;
      records.push(visit);
    }
    // save_operations_demo persists all records in one revision-checked transaction.
    return changes(records,'Held rooms for website checkout',profile);
  }
  const records = [first];
  if (first.companionReference) {
    const secondRef = await referenceFor(input.token + ':day');
    const visit = state.reservations.find(r => r.reference === secondRef);
    if (!visit || first.companionReference !== secondRef || visit.companionReference !== reference) return conflict;
    records.push(visit);
  }
  if (records.some(r => r.source !== 'website' || r.status !== first.status)) return conflict;
  if (input.action === 'hold' && (!!input.dayVisit !== (records.length === 2) ||
      !matchesHold(input, first) || first.guest.email !== input.guest.email ||
      first.guest.name !== input.guest.name || first.guest.phone !== input.guest.phone ||
      (input.dayVisit && !matchesHold(input.dayVisit, records[1])))) return conflict;
  const pending = first.status === 'pending';
  const ended = first.status === 'expired' || first.status === 'cancelled';
  if (!pending && (!ended || records.some(r => r.deposits.length))) return {result:receipt(records)};
  if (pending && records.some(r => !r.holdUntil || r.deposits.length)) return conflict;
  const activity = (r: Reservation, message: string) => [{actor,at,message},...r.activity];
  const due = (r: Reservation) => input.action === 'pay' && input.plan === 'full' ? r.total : r.deposit;
  if (input.action === 'pay' && (input.amount !== records.reduce((sum,r) => sum + due(r),0) ||
    input.currency !== 'PHP')) return conflict;
  if (ended || records.some(r => !(Date.parse(r.holdUntil!) > now) || r.arrival < today ||
    (r.arrival === r.departure && begins(r) <= localMinute(now)))) {
    const released = ended ? records : records.map(r => ({...r,status:'expired' as const,
      activity:activity(r,'Website hold expired')}));
    if (input.action === 'pay' && input.outcome === 'success' && !first.requests?.some(q => q.type === 'checkout')) {
      return reviewCheckout(released, input.amount, at);
    }
    return ended ? {result:receipt(records)} : changes(released,'Expired website hold');
  }
  if (input.action === 'cancel') {
    return changes(records.map(r => ({...r,status:'cancelled',holdUntil:undefined,
      activity:activity(r,'Website checkout cancelled')})),'Released website hold');
  }
  if (input.action !== 'pay') return {result:receipt(records)};
  if (input.outcome === 'declined') return {error:'Demo payment declined. You can retry while the rooms are held.'};
  return changes(records.map(r => ({...r, status:'confirmed', emailScheduleStartedAt:at, holdUntil:undefined,
    deposits:due(r) ? [{at,amount:due(r),paymentReference:'SIM-' + r.reference}] : [],
    activity:activity(r,'Simulated website payment received · Booking confirmed')})),'Recorded simulated website payment');
}
