import { timingSafeEqual } from 'node:crypto';
import { payments } from '../_shared/payments/service.ts';

Deno.serve(async (req) => {
  const key = Deno.env.get('PAYMENT_SCHEDULE_KEY');
  const encoder = new TextEncoder();
  const expected = encoder.encode('Bearer ' + key);
  const actual = encoder.encode(req.headers.get('Authorization') ?? '');
  if (!key || req.method !== 'POST' || expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return new Response(null, { status: 403 });
  try {
    return Response.json(await payments().reconcile());
  } catch {
    return new Response(null, { status: 503 });
  }
});
