// Opt in only on the isolated PayMongo test site.
export const hosted = import.meta.env.PUBLIC_PAYMONGO_MODE === 'test';

export function checkoutRequest(body: object) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (hosted) headers.set('apikey', import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return fetch(hosted ? import.meta.env.PUBLIC_SUPABASE_URL + '/functions/v1/booking-checkout' : '/api/demo-checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
}
