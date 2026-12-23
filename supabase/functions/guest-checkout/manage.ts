import { isActivity } from '../_shared/demo/commerce.ts';
import { activityError } from './activities.ts';
import { accessContent } from '../_shared/demo/email-templates.ts';
import { z } from 'zod';
import { amountReceived, validExpectedArrival, formatArrivalTime, begins, localMinute, readDate, reservationStayChanged, sameSelection, type Reservation } from '../_shared/demo/preview-data.ts';
import {
  activeRequest,
  eligible,
  proposedStay,
  publicBooking,
  recordRequest,
  sameQuote,
  summary,
  type BookingState,
  type GuestRequest,
  type Summary,
} from '../_shared/demo/requests.ts';
import { selectionSchema, visitSchema } from '../_shared/demo/commands.ts';

const proposal = z.object({
  visit: visitSchema.optional(),
  arrival: z.string().refine(readDate),
  departure: z.string().refine(readDate),
  partySize: z.int().positive(),
  quantities: z.record(z.string().max(80), z.int().positive().max(999)),
  selection: selectionSchema,
});
const token = z.uuidv4();
export const management = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('lookup'),
    reference: z.string().trim().toUpperCase().min(1).max(128),
    email: z.email().max(254),
  }),
  z.object({ action: z.literal('redeem'), token }),
  z.object({ action: z.literal('price'), input: proposal }),
  z.object({ action: z.literal('view'), token }),
  z.strictObject({ action: z.literal('arrival'), token, minutes: z.int().nullable(), date: z.string().refine(readDate) }),
  z.object({ action: z.literal('preview'), token, input: proposal, explain: z.boolean().optional() }),
  z.object({
    action: z.literal('submit'),
    token,
    id: z.uuid(),
    reason: z.string().trim().max(500),
    input: proposal.optional(),
    accepted: z.literal(true),
    applyFrom: z.unknown().optional(),
    quote: z.unknown(),
  }),
  z.object({ action: z.enum(['withdraw', 'accept']), token, id: z.uuid(), quote: z.unknown().optional() }),
]);

export function accessEmail(reference: string, origin: string, token: string) {
  const link = new URL('/manage-booking/#' + token, origin);
  return accessContent(reference, link.href);
}

export async function digest(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), (n) =>
    n.toString(16).padStart(2, '0')
  ).join('');
}

// Decide on the complete quote. Never apply just part of a guest's edits.
function reviewReason(r: Reservation, priced: Extract<ReturnType<typeof proposedStay>, { proposed: Summary }>) {
  const { quote, draft, proposed } = priced;
  if (!r.terms || !sameQuote(quote.terms, r.terms))
    return 'Staff need to verify the booking terms.';
  if ((quote.selection?.code ?? '') !== (r.selection?.code ?? ''))
    return 'Staff need to review the change to your promotion.';
  if (proposed.paid > Math.min(r.total, quote.total))
    return 'Staff need to review the excess payment.';
  if (proposed.paid < Math.max(r.deposit, quote.deposit))
    return 'Staff need to verify the additional deposit.';

  if (r.schedule?.kind === 'day' && (quote.total !== r.total || quote.deposit !== r.deposit))
    return 'Staff need to review the revised visit price.';
  const inventoryChanged = reservationStayChanged(r, quote, draft.quantities);
  if (!inventoryChanged && quote.partySize === r.partySize && sameSelection(r.selection, quote.selection))
    return 'No changes to apply.';
  if (inventoryChanged) {
    if (r.schedule?.kind === 'day') return 'Staff need to review the day visit change.';
    if (quote.schedule?.kind !== r.schedule?.kind)
      return 'Staff need to review a change of visit type.';
    if (r.units.some(unit => unit.assignment?.locked))
      return 'Staff need to check your assigned room.';
    if (r.adjustments?.some(isActivity))
      return 'Staff need to check your booked activities.';
    // Use the saved cancellation window for inventory changes in the demo.
    const cutoff = localMinute() + r.terms.cutoffHours * 60;
    if (Math.min(begins(r), begins(quote)) <= cutoff)
      return 'The original or new stay is within the cancellation window.';
  } else if (!sameQuote(quote.units, r.units) || !sameQuote(quote.charges, r.charges)) {
    return 'Staff need to verify the room assignment or rate.';
  }
  if (!sameQuote(quote.adjustments?.filter(isActivity) ?? [], r.adjustments?.filter(isActivity) ?? []))
    return 'Staff need to check your booked activities.';
}

export function manage(
  input: Exclude<z.infer<typeof management>, { action: 'lookup' | 'redeem' }>,
  state: BookingState,
  today: string,
  reference?: string
) {
  if (input.action === 'price') {
    const blocked = activityError(state.policy, input.input.selection);
    if (blocked) return blocked;
    const priced = proposedStay(state, input.input, today);
    return 'error' in priced ? priced : { result: priced.proposed };
  }
  const r = state.reservations.find((b) => b.reference === reference && b.source === 'website');
  if (!r) return { error: 'Access expired. Request another link.' };
  const view = { result: publicBooking(r, state) };
  if (input.action === 'view') return view;
  if (!eligible(r)) return { error: 'This booking is now read-only.' };
  if (input.action === 'arrival') {
    const minutes = input.minutes ?? undefined;
    if (r.schedule?.kind !== 'day' || input.date !== r.arrival || !validExpectedArrival(r.schedule, minutes))
      return { error: 'Check the visit date and choose an arrival within your reserved hours.' };
    if (minutes === r.expectedArrivalMinutes) return view;
    const message = minutes === undefined ? 'Expected arrival cleared' : 'Expected arrival updated to ' + formatArrivalTime(minutes);
    const booking = { ...r, expectedArrivalMinutes: minutes,
      activity: [{ actor: 'Website guest', at: new Date().toISOString(), message }, ...r.activity] };
    return { result: publicBooking(booking, state), changes: {
      reservations: [booking], guests: [], notifications: [], communications: [],
      events: [{ module: 'reservations', action: message, target: r.reference, details: ['Website guest'] }],
    } };
  }
  if ((input.action === 'preview' || input.action === 'submit') && input.input) {
    const blocked = activityError(state.policy, input.input.selection, r);
    if (blocked) return blocked;
  }
  if (input.action === 'preview') {
    const priced = proposedStay(state, input.input, today, r);
    if ('error' in priced) return priced;
    if (!input.explain) return { result: priced.proposed };
    const reason = reviewReason(r, priced);
    return { result: { ...priced.proposed, immediate: !reason, reviewReason: reason } };
  }
  const current = r.requests?.find(activeRequest);
  let updated = r;
  let request: GuestRequest;
  if (input.action === 'submit') {
    if (r.requests?.some((q) => q.id === input.id)) return view;
    if (current) return { error: 'Withdraw the open request first.' };
    const original = summary(r, amountReceived(r));
    const result = input.input && proposedStay(state, input.input, today, r);
    if (result && 'error' in result) return result;
    if (!sameQuote(input.quote, result?.proposed ?? original)) return { error: 'The quote changed. Review it again.' };
    request = {
      id: input.id,
      type: input.input ? 'modify' : 'cancel',
      at: new Date().toISOString(),
      status: 'pending',
      original,
      reason: input.reason,
      input: input.input,
      proposed: result?.proposed,
    };
    if (input.applyFrom !== undefined) {
      if (!result || !sameQuote(input.applyFrom, original) || input.reason || reviewReason(r, result))
        return { error: 'The booking changed. Refresh and review it again.' };
      const units = result.quote.units.map(unit => unit.lineId ? unit : { ...unit, lineId: crypto.randomUUID() });
      updated = { ...r, ...result.quote, units };
      request.status = 'approved';
      request.response = 'Your changes were applied automatically.';
    }
  } else {
    if (!current || current.id !== input.id) return view;
    if (input.action === 'accept' && current.status !== 'reconfirm') return view;
    if (input.action === 'accept' && !sameQuote(input.quote, current.proposed))
      return { error: 'The revised quote changed. Refresh and review it again.' };
    request = { ...current, status: input.action === 'withdraw' ? 'withdrawn' : 'pending' };
  }
  const { booking, notification, communication } = recordRequest(
    updated, request, request.status === 'approved' ? 'Website guest (automatic approval)' : 'Website guest'
  );
  return {
    result: publicBooking(booking, state),
    changes: {
      reservations: [booking],
      guests: [],
      notifications: [notification],
      communications: [communication],
      events: [
        {
          module: 'reservations',
          action: notification.title,
          target: r.reference,
          details: [request.type, request.status],
        },
      ],
    },
  };
}
