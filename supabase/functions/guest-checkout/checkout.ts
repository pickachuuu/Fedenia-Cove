import { activityError } from './activities.ts';
import { selectionSchema, visitSchema } from '../_shared/demo/commands.ts';
import { retainRedemption } from '../_shared/demo/commerce.ts';
import { z } from 'zod';
import { listedId } from '../_shared/demo/guest-catalog.ts';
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
export const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('hold'), visit: visitSchema.optional(), expectedArrivalMinutes: z.int().optional(), token, version: amount.optional(), guest, accepted: z.literal(true),
    arrival: z.string().refine(readDate), departure: z.string().refine(readDate), partySize: amount,
    lines: z.array(z.strictObject({ id: z.string().max(80), quantity: amount.max(999), nightly: amount,
      start: z.int(), end: z.int() })).min(1).max(999),
    selection:selectionSchema.optional(), total:z.int().nonnegative(), deposit:z.int().nonnegative(),
  }),
  z.strictObject({ action: z.literal('pay'), token, amount, currency: z.literal('PHP'),
    plan: z.enum(['deposit','full']), outcome: z.enum(['success','declined']) }),
  z.strictObject({ action: z.enum(['cancel','status']), token }),
]);

type Request = z.infer<typeof command>;
type State = { policy?: ResortPolicy; rooms: AccommodationType[]; reservations: Reservation[] };
const conflict = { error: 'The stay has changed. Return to the rooms and check the current price and availability.' };
const expired = { error: 'This hold has ended. Please check availability again.' };

// The public reference alone cannot authorize a payment or release.
async function referenceFor(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return 'WEB-' + Array.from(new Uint8Array(digest).slice(0,10), b => b.toString(16).padStart(2,'0')).join('').toUpperCase();
}

function receipt(r: Reservation) {
  return { reference:r.reference, status:r.status, total:r.total, deposit:r.deposit, holdUntil:r.holdUntil,
    paid:r.deposits.reduce((sum,p) => sum + p.amount,0) };
}

function changes(r: Reservation, action: string, profile?: GuestProfile) {
  r = retainRedemption(r);
  const paid = r.status === 'confirmed';
  return { result:receipt(r), changes:{
    reservations:[r], guests:profile ? [profile] : [],
    communications:paid ? [makeConfirmation(r,actor,'automatic',crypto.randomUUID())] : [],
    notifications:r.status === 'cancelled' ? [] : [reservationNotification(r,{
      kind: paid ? 'deposit_received' : r.status === 'expired' ? 'hold_expired' : 'created', at:r.activity[0].at,
    })],
    events:[{module:paid ? 'payments' : 'reservations', action, target:r.reference, details:['Website demo']}],
  }};
}

function createHold(input: Extract<Request,{action:'hold'}>, state: State, reference: string, today: string, now: number) {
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
  const guestId = crypto.randomUUID();
  const r: Reservation = { ...stay, ...quote, units, reference, guestId, guest:input.guest, expectedArrivalMinutes:input.expectedArrivalMinutes, partySize:input.partySize,
    source:'website', createdAt:at, status:quote.total ? 'pending' : 'confirmed', holdUntil:quote.total ? new Date(now + 10 * 60_000).toISOString() : undefined, deposits:[],
    activity:[{actor, at, message:quote.total ? 'Website checkout started · 10-minute hold' : 'No payment required · Booking confirmed'}] };
  return changes(r,'Held rooms for website checkout',{ ...input.guest, id:guestId, actor, createdAt:at, updatedAt:at });
}

export async function checkout(input: Request, state: State, today: string, now = Date.now()) {
  const reference = await referenceFor(input.token);
  const r = state.reservations.find(item => item.reference === reference);
  if (!r) return input.action === 'hold' ? createHold(input,state,reference,today,now) : expired;
  if (r.source !== 'website') return conflict;
  if (r.status !== 'pending') return {result:receipt(r)};
  if (!r.holdUntil || r.deposits.length) return conflict;
  const at = new Date(now).toISOString();
  const activity = (message: string) => [{actor,at,message},...r.activity];
  if (Date.parse(r.holdUntil) <= now || r.arrival < today || (r.arrival === r.departure && begins(r) <= localMinute(now))) {
    return changes({...r,status:'expired',activity:activity('Website hold expired')},'Expired website hold');
  }
  if (input.action === 'cancel') {
    return changes({...r,status:'cancelled',holdUntil:undefined,activity:activity('Website checkout cancelled')},'Released website hold');
  }
  if (input.action === 'hold' && (r.arrival !== input.arrival || r.departure !== input.departure ||
    ((!!input.visit || r.arrival === r.departure) && !sameSchedule(r, { ...input, schedule: input.visit })) ||
    r.expectedArrivalMinutes !== input.expectedArrivalMinutes || r.guest.email !== input.guest.email || r.partySize !== input.partySize || r.total !== input.total)) return conflict;
  if (input.action !== 'pay') return {result:receipt(r)};
  const amount = input.plan === 'full' ? r.total : r.deposit;
  if (input.amount !== amount || input.currency !== 'PHP') return conflict;
  if (input.outcome === 'declined') return {error:'Demo payment declined. You can retry while the rooms are held.'};
  const paymentReference = 'SIM-' + reference;
  return changes({...r, status:'confirmed', emailScheduleStartedAt:at, holdUntil:undefined, deposits:[{at,amount,paymentReference}],
    activity:activity('Simulated website payment received · Booking confirmed')},'Recorded simulated website payment');
}
