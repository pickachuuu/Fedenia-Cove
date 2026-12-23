import { accessContent } from '../_shared/demo/email-templates.ts';
import { z } from 'zod';
import { amountReceived, readDate } from '../_shared/demo/preview-data.ts';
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
} from '../_shared/demo/requests.ts';
import { selectionSchema } from '../_shared/demo/commands.ts';

const proposal = z.object({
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
  z.object({ action: z.literal('preview'), token, input: proposal }),
  z.object({
    action: z.literal('submit'),
    token,
    id: z.uuid(),
    reason: z.string().trim().max(500),
    input: proposal.optional(),
    accepted: z.literal(true),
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

export function manage(
  input: Exclude<z.infer<typeof management>, { action: 'lookup' | 'redeem' }>,
  state: BookingState,
  today: string,
  reference?: string
) {
  if (input.action === 'price') {
    const priced = proposedStay(state, input.input, today);
    return 'error' in priced ? priced : { result: priced.proposed };
  }
  const r = state.reservations.find((b) => b.reference === reference && b.source === 'website');
  if (!r) return { error: 'Access expired. Request another link.' };
  const view = { result: publicBooking(r, state) };
  if (input.action === 'view') return view;
  if (!eligible(r)) return { error: 'This booking is now read-only.' };
  if (input.action === 'preview') {
    const priced = proposedStay(state, input.input, today, r);
    return 'error' in priced ? priced : { result: priced.proposed };
  }
  const current = r.requests?.find(activeRequest);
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
  } else {
    if (!current || current.id !== input.id) return view;
    if (input.action === 'accept' && current.status !== 'reconfirm') return view;
    if (input.action === 'accept' && !sameQuote(input.quote, current.proposed))
      return { error: 'The revised quote changed. Refresh and review it again.' };
    request = { ...current, status: input.action === 'withdraw' ? 'withdrawn' : 'pending' };
  }
  const { booking, notification, communication } = recordRequest(r, request, 'Website guest');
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
