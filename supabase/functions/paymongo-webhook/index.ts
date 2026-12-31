import { notifications, verify } from '../_shared/payments/provider.ts';
import { background, payments } from '../_shared/payments/service.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const service = payments();
    const raw = new Uint8Array(await req.arrayBuffer());
    if (!verify(raw, req.headers.get('Paymongo-Signature') ?? '', service.config.signing))
      return new Response(null, { status: 401 });
    let events;
    try {
      events = notifications(raw, service.config.merchant);
    } catch {
      return new Response(null, { status: 400 });
    }
    for (const { id, payload } of events) await service.enqueue(id, payload);
    if (events.length)
      await background(
        (async () => {
          for (const { id } of events) await service.process(id);
          await service.deliver();
        })()
      );
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
});
