import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const method = z.enum(['gcash', 'paymaya', 'card', 'qrph']);
const identifier = z.string().regex(/^[\w-]{1,150}$/);
export function configuration() {
  const env = Deno.env;
  const mode = env.get('PAYMONGO_MODE');
  const secret = env.get('PAYMONGO_SECRET_KEY');
  const signing = env.get('PAYMONGO_WEBHOOK_SECRET');
  const origin = new URL(env.get('BOOKING_WEBSITE_ORIGIN') ?? '');
  const merchant = identifier.parse(env.get('PAYMONGO_MERCHANT_ID'));
  const methods = z
    .array(method)
    .min(1)
    .parse(
      env
        .get('PAYMONGO_PAYMENT_METHODS')
        ?.split(',')
        .map((x) => x.trim())
    );
  // A live deployment requires separate approval and production mail/inventory.
  if (
    mode !== 'test' ||
    !secret?.startsWith('sk_test_') ||
    !signing ||
    (origin.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origin.hostname))
  )
    throw Error('Test checkout not configured');
  return {
    secret,
    signing,
    merchant,
    origin: origin.origin,
    methods,
    scope: mode + ':' + merchant,
    enabled: env.get('ONLINE_PAYMENTS_ENABLED') === 'true',
  };
}
export type Config = ReturnType<typeof configuration>;

export function checkoutRequest(config: Config, id: string, amount: number) {
  const back = config.origin + '/book/?payment=';
  return {
    data: {
      attributes: {
        reference_number: id,
        payment_method_types: config.methods,
        line_items: [{ name: 'Fedenia Cove reservation', amount, quantity: 1, currency: 'PHP' }],
        success_url: back + 'return',
        cancel_url: back + 'cancel',
        send_email_receipt: false,
      },
    },
  };
}

export async function api(config: Config, path: string, body?: object, key?: string) {
  const response = await fetch('https://api.paymongo.com/' + path, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Basic ' + btoa(config.secret + ':'),
      'Content-Type': 'application/json',
      ...(key && { 'Idempotency-Key': key }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw Error('PayMongo returned HTTP ' + response.status);
  return (await response.json()).data;
}
const timestamp = z
  .union([z.int(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(typeof value === 'number' ? value * 1000 : value).toISOString());
const payment = z.object({
  id: identifier,
  attributes: z.object({
    livemode: z.literal(false).optional(),
    status: z.literal('paid'),
    amount: z.int().positive(),
    currency: z.string().length(3),
    fee: z.int().nullish(),
    net_amount: z.int().nullish(),
    source: z.object({ type: identifier }).nullish(),
    paid_at: timestamp.nullish(),
    created_at: timestamp.optional(),
  }),
});
export const session = z.object({
  id: identifier,
  attributes: z.object({
    livemode: z.literal(false).optional(),
    reference_number: z.string().max(200).nullish(),
    checkout_url: z.string().optional(),
    status: z.string().optional(),
    payments: z
      .array(
        z
          .object({
            attributes: z.object({ status: z.string() }).passthrough(),
          })
          .passthrough()
      )
      .nullish(),
  }),
});
export function hostedUrl(resource: z.infer<typeof session>, attempt: string) {
  const url = new URL(resource.attributes.checkout_url ?? '');
  if (
    url.origin !== 'https://checkout.paymongo.com' ||
    url.username ||
    url.password ||
    // V2's minimal create response can omit the reference. Settlement still requires it.
    (resource.attributes.reference_number != null && resource.attributes.reference_number !== attempt)
  )
    throw Error('Unexpected checkout');
  return url.href;
}
export function charges(raw: unknown) {
  const s = session.parse(raw);
  return (s.attributes.payments ?? [])
    .filter((p) => p.attributes.status === 'paid')
    .map((row) => {
      const { id, attributes: p } = payment.parse(row);
      return {
        kind: 'paid' as const,
        id,
        attempt: s.attributes.reference_number ?? '',
        session: s.id,
        currency: p.currency,
        amount: p.amount,
        method: p.source?.type ?? 'unknown',
        net: p.net_amount,
        fee: p.fee,
        at: p.paid_at ?? p.created_at ?? new Date().toISOString(),
      };
    });
}
export function refund(raw: unknown) {
  const { id, attributes: r } = z
    .object({
      id: identifier,
      attributes: z.object({
        livemode: z.literal(false).optional(),
        payment_id: identifier,
        currency: z.string().length(3),
        amount: z.int().positive(),
        status: z.enum(['processing', 'succeeded', 'failed']),
        reason: z.string().nullish(),
        updated_at: timestamp,
      }),
    })
    .parse(raw);
  return {
    kind: 'refund' as const,
    id,
    payment: r.payment_id,
    currency: r.currency,
    amount: r.amount,
    reason: r.reason ?? 'Dashboard refund',
    status: r.status,
    at: r.updated_at,
  };
}
export type EventData = ReturnType<typeof refund> | ReturnType<typeof charges>[number];

export function verify(raw: Uint8Array, header: string, secret: string, now = Date.now()) {
  const pairs = header.split(',').map((s) => s.trim().split('='));
  if (pairs.some((p) => p.length !== 2) || new Set(pairs.map((p) => p[0])).size !== pairs.length) return false;
  const { t, te } = Object.fromEntries(pairs);
  if (
    typeof t !== 'string' ||
    typeof te !== 'string' ||
    !/^\d{10}$/.test(t) ||
    Math.abs(+t - now / 1000) > 300 ||
    !/^[a-f\d]{64}$/i.test(te)
  )
    return false;
  const expected = createHmac('sha256', secret)
    .update(t + '.')
    .update(raw)
    .digest();
  return timingSafeEqual(
    expected,
    Uint8Array.from(te.match(/../g)!, (octet) => parseInt(octet, 16))
  );
}

// Keep only reconciliation fields. Never persist billing information or webhook secrets.
export function notifications(raw: Uint8Array, merchant: string) {
  const { data } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  const event = z
    .object({ type: z.string(), livemode: z.literal(false), organization_id: identifier.optional(), data: z.unknown() })
    .parse(data.attributes ?? data);
  if (event.organization_id && event.organization_id !== merchant) throw Error('Invalid account');
  const payloads =
    event.type === 'checkout_session.payment.paid'
      ? charges(event.data)
      : event.type === 'payment.refund.updated'
        ? [refund(event.data)]
        : [];
  if (event.type === 'checkout_session.payment.paid' && !payloads.length) throw Error('Payment missing');
  return payloads.map((payload, i) => {
    // Flat notifications can lack an event ID. A refund may transition twice in one second.
    const fallback = payload.kind === 'refund'
      ? [event.type, payload.id, payload.status, payload.at].join(':')
      : [event.type, payload.id, payload.at].join(':');
    return { id: (data.id ? identifier.parse(data.id) : fallback) + (i ? ':' + i : ''), payload };
  });
}
