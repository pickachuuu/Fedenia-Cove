import {
  amountReceived,
  begins,
  localMinute,
  lateCancellation,
  quoteStay,
  ratesFor,
  assignLines,
  termsText,
  formatMoney,
  quantitiesForUnits,
  type Reservation,
  type ResortPolicy,
  type AccommodationType,
  type Selection,
} from './preview-data.ts';
import { listedId, publicId } from './guest-catalog.ts';
import type { ReservationDraft, WorkspaceState } from './workspace.ts';
import type { DemoChange } from './commands.ts';
import type { Communication } from './communications.ts';
import { reservationNotification } from './reservation-notifications.ts';

export type BookingState = { rooms: AccommodationType[]; policy?: ResortPolicy; reservations: Reservation[] };
export type Proposal = {
  arrival: string;
  departure: string;
  partySize: number;
  quantities: Record<string, number>;
  selection: Selection;
};
type Status = 'pending' | 'reconfirm' | 'approved' | 'declined' | 'withdrawn' | 'closed';
export type GuestRequest = {
  id: string;
  type: 'modify' | 'cancel';
  status: Status;
  at: string;
  reason: string;
  input?: Proposal;
  history?: { at: string; status: Status; actor: string; message?: string; quote?: Summary }[];
  original: Summary;
  proposed?: Summary;
  response?: string;
  reviewedBy?: string;
  updatedAt?: string;
};
export const activeRequest = (q: GuestRequest) => q.status === 'pending' || q.status === 'reconfirm';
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
    terms: r.terms && termsText(r.terms),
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
    } {
  const { arrival, departure, partySize, selection } = input;
  const quantities: Record<string, number> = {};
  let schedule: Reservation['schedule'];
  for (const [slug, count] of Object.entries(input.quantities)) {
    const room = state.rooms.find((r) => listedId(r) === slug && r.physical && !r.facility);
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
  const stay = { arrival, departure, schedule };
  if (!schedule || arrival < today || departure <= arrival || (original && begins(stay) <= localMinute()))
    return { error: 'Choose a valid upcoming stay.' };
  const bookings = state.reservations.filter(
    (r) => !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= Date.now())
  );
  const quote = quoteStay(
    stay,
    partySize,
    quantities,
    bookings,
    original,
    undefined,
    state.rooms,
    state.policy,
    today,
    selection
  );
  if ('error' in quote) return quote;
  const units = assignLines(quote.units, stay, state.rooms, bookings, original, {}, false);
  if (typeof units === 'string') return { error: units };
  return {
    draft: { ...stay, quantities, partySize, selection },
    proposed: summary({ ...stay, ...quote, partySize }, original ? amountReceived(original) : 0),
  };
}

export function publicBooking(r: Reservation, state: BookingState) {
  return {
    ...summary(r, amountReceived(r)),
    refunded: r.deposits.reduce((sum, p) => sum + Math.max(0, -p.amount), 0),
    reference: r.reference,
    status: r.status,
    editable: eligible(r),
    late: !r.terms || lateCancellation(r),
    requests: r.requests?.map(({ reviewedBy: _, input: __, history: ___, ...rest }) => rest) ?? [],
    spaces: state.rooms.flatMap((room) => {
      const id = listedId(room);
      return id && room.physical && !room.facility && ratesFor(room).some((v) => v.kind === 'overnight')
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
      .filter((a) => a.enabled)
      .map(({ photoId: _privatePhoto, ...a }) => ({ ...a, rooms: a.rooms.map((id) => listed.get(id) ?? 'unlisted') })) ?? []
  );
}

export function recordRequest(r: Reservation, q: GuestRequest, actor: string) {
  const at = new Date().toISOString();
  const message =
    (q.type === 'cancel' ? 'Cancellation' : 'Change') +
    ' request · ' +
    (q.status === 'reconfirm' ? 'awaiting guest confirmation' : q.status);
  const history = [...(q.history ?? []), { at, status: q.status, actor, message: q.response, quote: q.proposed }];
  const booking = {
    ...r,
    requests: [{ ...q, history, updatedAt: at }, ...(r.requests ?? []).filter((x) => x.id !== q.id)],
    activity: [{ at, actor, message }, ...r.activity],
  };
  const notification = { ...reservationNotification(booking, { kind: 'request', at }), title: message };
  const communication: Communication = {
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
      message,
      'Booking ' + r.reference,
      q.response,
      q.status === 'approved' && q.type === 'modify'
        ? 'Total ' +
          formatMoney(r.total) +
          '. Additional deposit due ' +
          formatMoney(Math.max(0, r.deposit - amountReceived(r))) +
          '.'
        : '',
      'Open Manage Booking on the resort website to review your reservation.',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
  return { booking, communication, notification };
}

export function reviewRequest(state: WorkspaceState, change: Extract<DemoChange, { kind: 'review' }>, admin: boolean) {
  const r = state.reservations.find((v) => v.reference === change.reference);
  const q = r?.requests?.find((item) => item.id === change.id);
  if (!r || !q || q.type !== change.requestType || !activeRequest(q)) return { error: 'Request no longer available.' };
  if (q.type === 'cancel' && !admin && (!r.terms || lateCancellation(r)))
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
    if ('error' in result) {
      if (q.input?.selection.code && result.error?.includes('promotion')) {
        const input = { ...q.input, selection: { ...q.input.selection, code: '' } };
        const revised = proposedStay(state, input, state.startDate, r);
        if ('error' in revised) return { error: revised.error };
        return {
          decision: {
            ...decision,
            input,
            status: 'reconfirm' as const,
            proposed: revised.proposed,
            response: 'The promotion no longer applies. Review the new total. ' + change.reason,
          },
        };
      }
      return { error: result.error };
    }
    if (!sameQuote(result.proposed, q.proposed)) {
      decision.status = 'reconfirm';
      decision.proposed = result.proposed;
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
