import { Webhook } from 'svix';
import { z } from 'npm:zod@4.6.7';

const event = z.object({
  type: z.enum(['email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.failed', 'email.suppressed']),
  created_at: z.iso.datetime({ offset: true }),
  data: z.object({ email_id: z.guid(), tags: z.object({ booking_attempt: z.guid() }) }),
});

export type DeliveryEvent = {
  p_id: string; p_provider_id: string; p_delivery: string; p_at: string;
};

export async function receive(request: Request, secret: string | undefined,
  record: (input: DeliveryEvent) => Promise<boolean>) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!secret) return new Response(null, { status: 503 });

  let payload: unknown;
  try {
    const raw = await request.text();
    payload = new Webhook(secret).verify(raw, Object.fromEntries(request.headers));
  } catch {
    return new Response(null, { status: 401 });
  }

  // The account also sends other mail. Discard everything except tagged booking events.
  const parsed = event.safeParse(payload);
  if (!parsed.success) return new Response(null, { status: 204 });
  const { type, created_at, data } = parsed.data;
  try {
    const done = await record({
      p_id: data.tags.booking_attempt, p_provider_id: data.email_id,
      p_delivery: type === 'email.delivery_delayed' ? 'delayed' : type.slice(6), p_at: created_at,
    });
    // Resend may deliver the webhook before the send response has been committed.
    return new Response(null, { status: done ? 204 : 503 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
