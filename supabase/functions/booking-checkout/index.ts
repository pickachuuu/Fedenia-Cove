import { today } from '@internationalized/date';
import { z } from 'zod';
import { checkout, command, referenceFor } from '../guest-checkout/checkout.ts';
import { management, manage, accessEmail, digest } from '../guest-checkout/manage.ts';
import { continuity, notice } from '../_shared/demo/continuity.ts';
import { configuredMailbox, sendTestConfirmation } from '../_shared/demo/resend.ts';
import { checkoutRequest } from '../_shared/payments/provider.ts';
import { background, payments, queueMail, type Attempt } from '../_shared/payments/service.ts';

Deno.serve(async (req) => {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Headers': 'apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  });
  const reply = (body: object, status = 200) => Response.json(body, { headers, status });
  const invalid = () => reply({ error: 'Check your booking request.' }, 400);
  try {
    const service = payments();
    const { admin, property, config } = service;
    if (req.headers.get('origin') !== config.origin) return reply({}, 403);
    headers.set('Access-Control-Allow-Origin', config.origin);
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST' || !req.headers.get('content-type')?.startsWith('application/json')) return invalid();
    if (Number(req.headers.get('content-length')) > 65536) return invalid();
    const raw = await req.text();
    if (raw.length > 65536) return invalid();
    const body = JSON.parse(raw);
    const action = body?.action;
    if (!['hold', 'status', 'cancel', 'price', 'lookup', 'redeem', 'view'].includes(action)) return invalid();
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
    if (
      !(await service.store('limit', {
        id: action + ':' + (await digest(ip)),
        max: action === 'hold' || action === 'lookup' ? 10 : 400,
      }))
    )
      return reply({ error: 'Too many requests. Please wait before retrying.' }, 429);
    const day = today('Asia/Manila').toString();
    if (['price', 'lookup', 'redeem', 'view'].includes(action)) {
      const input = management.parse(body);
      if (input.action === 'price' || input.action === 'view') {
        const access =
          input.action === 'view'
            ? await admin.rpc('demo_guest_access', {
                p_property_id: property,
                p_action: 'read',
                p_digest: await digest(input.token),
              })
            : null;
        const response = manage(input, await service.read(), day, access?.data);
        return 'error' in response
          ? reply(response, 409)
          : reply(input.action === 'view' ? { ...response.result, editable: false } : response.result);
      }
      if (input.action !== 'lookup' && input.action !== 'redeem') return invalid();
      const session = crypto.randomUUID();
      const token = input.action === 'lookup' ? crypto.randomUUID() : input.token;
      const { data: reference, error } = await admin.rpc('demo_guest_access', {
        p_property_id: property,
        p_digest: await digest(token),
        ...(input.action === 'lookup'
          ? { p_action: 'issue', p_reference: input.reference, p_email: input.email }
          : { p_action: 'redeem', p_session: await digest(session) }),
      });
      if (error) throw error;
      if (input.action === 'redeem')
        return reference ? reply({ session }) : reply({ error: 'Request a new booking link.' }, 409);
      const mailbox = configuredMailbox(Deno.env.get('BOOKING_TEST_RECIPIENT'));
      if (reference && mailbox && mailbox.toLowerCase() === input.email.toLowerCase()) {
        await background(
          sendTestConfirmation(
            {
              id: crypto.randomUUID(),
              guestId: 'access',
              reference,
              actor: 'Website',
              at: new Date().toISOString(),
              status: 'pending',
              origin: 'automatic',
              recipient: mailbox,
              testRecipient: mailbox,
              ...accessEmail(reference, config.origin, token),
            },
            Deno.env.get('RESEND_BOOKINGS_API_KEY'),
            mailbox
          )
        );
      }
      return reply({ sent: true });
    }
    const { plan, ...fields } = body;
    const input = command.parse(fields);
    if (input.action === 'pay') return invalid();
    const reference = await referenceFor(input.token);
    if (action === 'hold') {
      z.enum(['deposit', 'full']).parse(plan);
      const status = await continuity(admin, property, null)({ action: 'status' });
      if (!config.enabled || status.paused)
        return reply({ error: notice(status) ?? 'Checkout is temporarily closed.' }, 409);
    }
    for (let retry = 0; retry < 3; retry++) {
      const state = await service.read();
      let a = await service.store<Attempt>('attempt', { reference });
      if (action === 'hold' && a.id && a.plan !== plan) return reply({ error: 'Resume your original checkout.' }, 409);
      const change = await checkout(input, state, day);
      if ('error' in change) {
        if (a.review) return reply({ reference, paymentReview: a.review, status: 'review' });
        return reply(change, 409);
      }
      const result = change.result;
      if ('changes' in change && change.changes) {
        const start = action === 'hold' && !a.id;
        const id = start ? crypto.randomUUID() : a.id;
        const amount = plan === 'full' ? result.total : result.deposit;
        if (!start && !a.id) return invalid();
        if (start && amount > 0 && amount < 100)
          return reply({ error: 'Contact the resort for payments below ₱1.' }, 409);
        queueMail(change.changes.communications);
        if (
          !(await service.store(start ? 'start' : 'release', {
            id,
            version: state.version,
            changes: change.changes,
            ...(start && { amount, plan, request: checkoutRequest(config, id, amount) }),
          }))
        )
          continue;
        a = await service.store<Attempt>('attempt', { reference });
        if (!a.id) {
          await background(service.deliver());
          return reply(result);
        }
        if (!start && a.state === 'closing') await background(service.check(a));
      }
      if (a.state === 'creating' && action === 'hold' && Date.parse(a.deadline) > Date.now()) {
        a = await service.attach(a);
        // A staff action or deadline may have closed the hold during the provider call.
        if (a.state === 'closing') await background(service.check(a));
      }
      if (a.review) return reply({ ...result, paymentReview: a.review });
      const open = a.state === 'open' && result.status === 'pending' && Date.parse(a.deadline) > Date.now();
      const verifying = a.state === 'creating' || a.state === 'closing' || (a.state === 'open' && !open);
      return reply({
        ...result,
        verifying,
        checkoutUrl: open ? a.checkout_url : undefined,
        status: a.state === 'expired' && result.status === 'pending' ? 'expired' : result.status,
      });
    }
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError) return invalid();
  }
  return reply({ error: 'Check the booking status before trying again.' }, 503);
});
