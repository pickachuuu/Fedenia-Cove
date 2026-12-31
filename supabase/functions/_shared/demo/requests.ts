import { isActivity, unavailablePromotion } from './commerce.ts';
import {
  amountReceived,
  accommodationGroups,
  begins, ends,
  localMinute,
  needsCancellationReview,
  quoteStay,
  ratesFor,
  matchesRate,
  reservationStayChanged,
  assignLines,
  termsText,
  formatMoney,
  quantitiesForUnits,
  type Reservation, type Stay,
  type ResortPolicy,
  type AccommodationType,
  type Selection,
} from './preview-data.ts';
import { listedId, publicId } from './guest-catalog.ts';
import type { ReservationDraft, WorkspaceState } from './workspace.ts';
import type { DemoChange } from './commands.ts';
import { bookingDetails, type Communication } from './communications.ts';
import { reservationNotification } from './reservation-notifications.ts';

export type BookingState = { rooms: AccommodationType[]; policy?: ResortPolicy; reservations: Reservation[] };
export type Proposal = {
  visit?: { kind: 'day' | 'fixed' | 'hourly'; start: number; end: number };
  arrival: string;
  departure: string;
  partySize: number;
  quantities: Record<string, number>;
  selection: Selection;
};
type Status = 'awaiting_payment' | 'paying' | 'expired' | 'payment_review' | 'pending' | 'reconfirm' | 'approved' | 'declined' | 'withdrawn' | 'closed';
export type GuestRequest = {
  id: string;
  type: 'modify' | 'cancel' | 'checkout';
  status: Status;
  at: string;
  reason: string;
  input?: Proposal;
  history?: { at: string; status: Status; actor: string; message?: string; quote?: Summary }[];
  original: Summary;
  proposed?: Summary;
  response?: string;
  reviewedBy?: string;
  desk?: boolean;
  payment?: { id: string; amount: number; until: string; held?: Priced };
  updatedAt?: string;
};
export const activeRequest = (q: GuestRequest) => q.status === 'pending' || q.status === 'reconfirm';
export function effectiveRequest(q: GuestRequest): GuestRequest {
  if (q.status === 'paying' && (!q.payment || !(Date.parse(q.payment.until) > Date.now())))
    return { ...q, status: 'expired', response: 'The payment hold expired. Your original booking is unchanged.' };
  return q;
}
export const openRequest = (q: GuestRequest) =>
  activeRequest(q) || q.status === 'awaiting_payment' || effectiveRequest(q).status === 'paying';

export const eligible = (r: Reservation) =>
  r.source === 'website' &&
  r.status === 'confirmed' &&
  !r.checkedInAt &&
  !r.checkedOutAt &&
  !r.wholeResort &&
  begins(r) > localMinute();

type Priced = Pick<
  Reservation,
  | 'units'
  | 'arrival'
  | 'departure'
  | 'partySize'
  | 'terms'
  | 'charges'
  | 'total'
  | 'deposit'
  | 'selection'
  | 'adjustments'
  | 'schedule'
>;
export function extensionDue(r: Reservation, stay: Stay, total: number) {
  if (!r.checkedInAt || r.checkedOutAt || ends(stay) <= ends(r)) return 0;
  return Math.max(0, total - Math.max(r.total, amountReceived(r)));
}

export function summary(r: Priced, paid: number) {
  const rooms = Object.entries(quantitiesForUnits(r.units)).map(([id, quantity]) => ({
    id: publicId(id),
    name: r.units.find((unit) => unit.type === id)!.name,
    quantity: quantity!,
  }));
  return {
    arrival: r.arrival,
    departure: r.departure,
    partySize: r.partySize,
    rooms,
    start: r.schedule?.start,
    end: r.schedule?.end,
    terms: r.terms && termsText(r.terms, false, r.arrival === r.departure),
    version: r.terms?.version,
    cutoffHours: r.terms?.cutoffHours,
    total: r.total,
    deposit: r.deposit,
    paid,
    selection: r.selection,
    adjustments: r.adjustments,
    charges: r.charges?.map(({ name, date, quantity, price, hours, percent }) => ({
      name,
      date,
      quantity,
      price,
      hours,
      percent,
    })),
  };
}
export type Summary = ReturnType<typeof summary>;
export function sameQuote(a: unknown, b: unknown) {
  const stable = (v: unknown) =>
    JSON.stringify(v, (_, x) =>
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, x[k]])
          )
        : x
    );
  return stable(a) === stable(b);
}

export function proposedStay(
  state: BookingState,
  input: Proposal,
  today: string,
  original?: Reservation
):
  | { error: string }
  | {
      draft: Pick<ReservationDraft, 'arrival' | 'departure' | 'schedule' | 'quantities' | 'partySize' | 'selection'>;
      proposed: Summary;
      quote: Priced;
    } {
  const { arrival, departure, partySize, selection } = input;
  if (original && (selection.code ?? '') !== (original.selection?.code ?? ''))
    return { error: 'Promotion codes cannot be changed after booking.' };
  const quantities: Record<string, number> = {};
  const timed = arrival === departure;
  const visit = input.visit ?? (timed ? original?.schedule : undefined);
  if (visit && visit.kind !== 'day' && (!original || original.schedule?.kind !== visit.kind))
    return { error: 'Choose a published day visit.' };
  if (original && (original.arrival === original.departure) !== timed)
    return { error: 'Keep the original booking type.' };
  if (timed !== !!visit || visit?.kind === 'overnight') return { error: 'Choose a valid visit time.' };
  let schedule: Reservation['schedule'] = visit;
  for (const [slug, count] of Object.entries(input.quantities)) {
    const room = state.rooms.find((r) => listedId(r) === slug && r.physical && !r.facility);
    if (room && visit) {
      quantities[room.id] = count;
      continue;
    }
    const rate = room && ratesFor(room).find((v) => v.kind === 'overnight');
    if (
      !room ||
      rate?.kind !== 'overnight' ||
      (schedule && (schedule.start !== rate.start || schedule.end !== rate.end))
    )
      return { error: 'Choose available spaces with matching check-in times.' };
    schedule = { kind: 'overnight', start: rate.start, end: rate.end };
    quantities[room.id] = count;
  }
  // Older bookings may occupy only part of a published package. Keep them intact
  // until a date or space change is explicitly quoted and approved.
  if (original?.schedule?.kind === 'day' && !input.visit &&
      reservationStayChanged(original, { arrival, departure, schedule }, quantities)) {
    let published: Reservation['schedule'];
    for (const id of Object.keys(quantities)) {
      const room = state.rooms.find(room => room.id === id);
      const rate = room && ratesFor(room).find(rate => rate.kind === 'day');
      if (rate?.kind !== 'day' || (published && (published.start !== rate.start || published.end !== rate.end)))
        return { error: 'Choose spaces with matching visit hours.' };
      published = { kind: 'day', start: rate.start, end: rate.end };
    }
    schedule = published;
  }
  const stay = { arrival, departure, schedule };
  if (!schedule || arrival < today || departure < arrival || ((original || timed) && begins(stay) <= localMinute()))
    return { error: 'Choose a valid upcoming stay.' };
  const bookings = state.reservations.filter(
    (r) => !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= Date.now())
  );
  const price = (items: Selection) =>
    quoteStay(stay, partySize, quantities, bookings, original, undefined, state.rooms, state.policy, today, items);
  let quote = price(selection);
  // A stay change can invalidate the booked discount. Show that loss before the guest submits.
  if (original && selection.code && 'error' in quote && quote.error === unavailablePromotion)
    quote = price({ ...selection, code: '' });
  if ('error' in quote) return quote;
  const units = assignLines(quote.units, stay, state.rooms, bookings, original, {}, false);
  if (typeof units === 'string') return { error: units };
  const priced = { ...stay, ...quote, partySize, units };
  return {
    quote: priced,
    draft: { ...stay, quantities, partySize, selection: quote.selection },
    proposed: summary(priced, original ? amountReceived(original) : 0),
  };
}

export function publicBooking(r: Reservation, state: BookingState) {
  return {
    ...summary(r, amountReceived(r)),
    refunded: r.deposits.reduce((sum, p) => sum + Math.max(0, -p.amount), 0),
    reference: r.reference,
    status: r.status,
    editable: eligible(r),
    expectedArrivalMinutes: r.expectedArrivalMinutes,
    late: needsCancellationReview(r),
    requests: r.requests?.map(effectiveRequest).map(({ reviewedBy: _, input: __, history: ___, payment, ...rest }) => ({
      ...rest, payment: payment && { id: payment.id, amount: payment.amount, until: payment.until, remainingMs: Math.max(0, Date.parse(payment.until) - Date.now()) },
    })) ?? [],
    spaces: state.rooms.flatMap((room) => {
      const id = listedId(room);
      return id && room.physical && !room.facility && ratesFor(room).some(rate => matchesRate(rate, r) ||
        (rate.kind === 'day' && r.schedule?.kind === 'day' && rate.start <= r.schedule.start && rate.end >= r.schedule.end))
        ? [{ id, name: room.name, capacity: room.capacity, sleeps: room.occupancy }]
        : [];
    }),
    addons: publicAddons(state.policy, state.rooms),
  };
}
export function publicAddons(policy: ResortPolicy | undefined, rooms: AccommodationType[]) {
  const listed = new Map(rooms.map(room => [room.id, listedId(room)]));
  return (
    policy?.catalog?.addons
      .filter((a) => a.enabled && !isActivity(a))
      .map(({ photoId: _privatePhoto, ...a }) => ({ ...a, rooms: a.rooms.map((id) => listed.get(id) ?? 'unlisted') })) ?? []
  );
}

export function recordRequest(r: Reservation, q: GuestRequest, actor: string, at = new Date().toISOString()) {
  const labels: Partial<Record<Status, string>> = {
    awaiting_payment: 'approved for payment', paying: 'payment hold started', payment_review: 'payment needs review',
    reconfirm: 'awaiting guest confirmation',
  };
  const message = q.type === 'checkout'
    ? (q.status === 'closed' ? 'Checkout payment review closed' : 'Checkout payment needs review')
    : (q.type === 'cancel' ? 'Cancellation' : 'Change') +
    ' request · ' +
    (labels[q.status] ?? q.status);
  const history = [...(q.history ?? []), { at, status: q.status, actor, message: q.response, quote: q.proposed }];
  const booking = {
    ...r,
    requests: [{ ...q, history, updatedAt: at }, ...(r.requests ?? []).filter((x) => x.id !== q.id)],
    activity: [{ at, actor, message }, ...r.activity],
  };
  const notification = { ...reservationNotification(booking, { kind: 'request', at }), title: message };
  const communication: Communication = {
    rooms: r.wholeResort || q.type === 'checkout' ? undefined : accommodationGroups(r.units),
    id: crypto.randomUUID(),
    reference: r.reference,
    guestId: r.guestId!,
    actor,
    at,
    recipient: r.guest.email,
    kind: 'update',
    origin: 'automatic',
    status: 'simulated',
    subject: message + ' · ' + r.reference,
    body: [
      // A payment under review must never look like a confirmed stay.
      ...(q.type === 'checkout' ? [message, 'Booking ' + r.reference] : [
        'Maayong adlaw, ' + r.guest.name + '!', message, bookingDetails(r, r.status === 'cancelled'),
      ]),
      q.response,
      q.status === 'awaiting_payment' ? 'Open Manage Booking to check availability and pay the additional deposit. Your original stay remains confirmed until payment.' : '',
      q.status === 'paying' && q.payment ? 'Payment due ' + formatMoney(q.payment.amount) + '. Hold ends ' + q.payment.until + '.' : '',
      q.status === 'approved' && q.type === 'modify'
        ? 'Total ' +
          formatMoney(r.total) +
          '. Additional deposit due ' +
          formatMoney(Math.max(0, r.deposit - amountReceived(r))) +
          '.'
        : '',
      q.type === 'checkout' ? 'Please contact the resort with your booking reference if you have questions.' :
      q.desk ? 'Please contact the front desk about this extension.' : 'Open Manage Booking on the resort website to review your reservation.',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
  return { booking, communication, notification };
}

export function reviewRequest(state: WorkspaceState, change: Extract<DemoChange, { kind: 'review' }>, admin: boolean) {
  const r = state.reservations.find((v) => v.reference === change.reference);
  const q = r?.requests?.find((item) => item.id === change.id);
  if (change.decision === 'collect' || change.decision === 'release')
    return { error: 'Use the front desk payment flow.' };
  if (change.decision === 'resolve') {
    if (!admin || !q || q.type !== change.requestType || q.status !== 'payment_review' || !change.reason.trim())
      return { error: 'Admin payment review and a resolution message are required.' };
    const decision: GuestRequest = { ...q, status: 'closed', reviewedBy: state.actor, response: change.reason };
    return { decision };
  }
  if (!r || !q || q.type !== change.requestType || !activeRequest(q)) return { error: 'Request no longer available.' };
  if (q.type === 'cancel' && !admin && needsCancellationReview(r))
    return { error: 'Resort Admin review required.' };
  const decision: GuestRequest = { ...q, reviewedBy: state.actor, response: change.reason };
  if (!eligible(r) || !sameQuote({ ...q.original, paid: 0 }, { ...summary(r, 0) })) decision.status = 'closed';
  else if (change.decision === 'decline') {
    if (!change.reason) return { error: 'Give the guest a reason.' };
    decision.status = 'declined';
  } else if (q.status === 'reconfirm') return { error: 'Waiting for guest acceptance.' };
  else if (q.type === 'cancel') {
    const error = state.recordException(r.reference, 'cancel', 'Guest request');
    if (error) return { error };
    decision.status = 'approved';
  } else {
    const result = proposedStay(state, q.input!, state.startDate, r);
    if ('error' in result) return { error: result.error };
    if (!sameQuote(result.proposed, q.proposed)) {
      decision.status = 'reconfirm';
      decision.proposed = result.proposed;
      if (q.proposed?.selection?.code && !result.proposed.selection?.code)
        decision.response = 'The promotion no longer applies. Review the new total. ' + change.reason;
    } else if (result.proposed.deposit > result.proposed.paid) {
      decision.original = summary(r, amountReceived(r));
      decision.status = 'awaiting_payment';
    } else {
      const error = state.updateReservation(r.reference, {
        ...result.draft,
        guest: r.guest,
        expectedArrivalMinutes: r.expectedArrivalMinutes,
      });
      if (error) return { error };
      decision.status = 'approved';
    }
  }
  return { decision };
}
