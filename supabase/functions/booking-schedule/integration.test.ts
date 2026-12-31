import assert from 'node:assert/strict';
import { sampleReservations, type Reservation } from '../_shared/demo/preview-data.ts';
import type { Communication } from '../_shared/demo/communications.ts';

// Run the deployed entry point in a sandbox. No access to real env, network or database.
type Handler = (request: Request) => Promise<Response>;
const now = Date.parse('2027-01-01T09:05:00+08:00');
const hour = 3600000;
const offset = (hours: number) => new Date(now + hours * hour).toISOString();
const booked = {
  ...sampleReservations('2027-01-03')[0], guestId: 'guest', emailScheduleStartedAt: offset(-1),
};
const pending = { ...booked, status: 'pending' as const, deposits: [], holdUntil: offset(12) };
const mailbox = 'test@example.test';
const property = crypto.randomUUID();
const provider = crypto.randomUUID();
const photo = crypto.randomUUID();
const published = {
  id: crypto.randomUUID(), name: 'New villa', website: { published:true }, nightlyPrice: 500000,
  physical: [{id:crypto.randomUUID(),name:'101'}], photoIds:[crypto.randomUUID(), photo],
};

let handler: Handler | undefined;
async function sandbox(run: (ctx: ReturnType<typeof harness>) => Promise<void>) {
  const ctx = harness();
  const originals = [Deno.serve, Deno.env.get, globalThis.fetch, Date.now] as const;
  try {
    Object.assign(Deno, { serve: (fn: Handler) => { handler = fn; } });
    Deno.env.get = key => ctx.config[key];
    globalThis.fetch = ctx.fetch;
    Date.now = () => now;
    await import('./index.ts');
    await run(ctx);
    assert.deepEqual(ctx.unexpected, []);
  } finally {
    Object.assign(Deno, { serve: originals[0] });
    Deno.env.get = originals[1];
    globalThis.fetch = originals[2];
    Date.now = originals[3];
  }
}

function harness() {
  const config: Record<string, string> = {
    BOOKING_SCHEDULE_KEY: 'test-only', SUPABASE_URL: 'https://db.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service', OPERATIONS_PROPERTY_ID: property,
    BOOKING_TEST_RECIPIENT: mailbox, RESEND_BOOKINGS_API_KEY: 'mock-provider',
  };
  const claimed = new Map<string, Communication>();
  const sent: { to: string[]; tags: { value: string }[]; subject: string; html: string; attachments: {content_id:string}[] }[] = [];
  const finished: { p_id: string; p_result: { status: string; providerId?: string } }[] = [];
  const unexpected: string[] = [];
  const ctx = {
    config, sent, claimed, finished, unexpected,
    bookings: [booked] as Reservation[], excluded: [] as string[],
    providerStatus: 200, loseClaim: false, failSave: false, calls: 0,
    async invoke(token='test-only', method='POST') {
      assert.ok(handler);
      return await handler(new Request('https://example.test', {
        method, headers: { Authorization: 'Bearer ' + token },
      }));
    },
    fetch: async (target: RequestInfo | URL, init?: RequestInit) => {
      ctx.calls++;
      const req = new Request(target, init);
      const root = 'https://db.example.test/storage/v1/object/resort-media/' + property + '/spaces/';
      if (req.url === root + published.photoIds[0] + '/thumbnail.webp') return Response.json({}, {status:404});
      if (req.url === root + photo + '/thumbnail.webp') {
        const frame = Uint8Array.from(atob('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoEAAMAAUAmJaACdLoAA5gA/vtV4/+lwf/S4P/pcH/pcH8bss4bpAAA'), c=>c.charCodeAt(0));
        return new Response(frame, {headers:{'Content-Type':'image/webp'}});
      }
      const body = await req.json();
      if (req.url === 'https://api.resend.com/emails') {
        sent.push(body);
        return Response.json({ id: provider }, { status: ctx.providerStatus });
      }
      if (body.p_property_id !== property) unexpected.push('wrong property');
      const prefix = 'https://db.example.test/rest/v1/rpc/';
      switch (req.url) {
        case prefix + 'read_operations_demo':
          return Response.json({rooms:[published]});
        case prefix + 'demo_email_candidates':
          return Response.json(ctx.bookings.map(booking => ({ booking, excluded: ctx.excluded })));
        case prefix + 'claim_demo_email': {
          const msg: Communication = body.p_message;
          const key = msg.reference + '/' + msg.kind;
          if (ctx.loseClaim || claimed.has(key)) return Response.json(false);
          claimed.set(key, msg);
          return Response.json(true);
        }
        case prefix + 'finish_demo_confirmation':
          finished.push(body);
          return Response.json(!ctx.failSave);
        default:
          unexpected.push(req.url);
          return Response.json({}, { status: 400 });
      }
    },
  };
  return ctx;
}

Deno.test('scheduler rejects unauthorized runs and invalid destinations before any RPC', () => sandbox(async ctx => {
  assert.equal((await ctx.invoke('incorrect')).status, 401);
  assert.equal((await ctx.invoke('test-only', 'GET')).status, 401);
  ctx.config.BOOKING_TEST_RECIPIENT = 'a@example.test,b@example.test';
  assert.equal((await ctx.invoke()).status, 503);
  assert.equal(ctx.calls, 0);
}));

Deno.test('all seven notices use the next available photo of a newly published room and track one outcome per claim', () => sandbox(async ctx => {
  ctx.bookings = [
    { ...pending, emailScheduleStartedAt: offset(-0.5) }, pending, { ...pending, holdUntil: offset(-1) },
    booked, { ...booked, arrival: '2027-01-02' }, { ...booked, checkedOutAt: offset(-1) },
    { ...booked, checkedOutAt: offset(-24) }, { ...booked, status: 'cancelled' as const },
    { ...booked, checkedInAt: offset(-1) }, { ...booked, emailScheduleStartedAt: undefined },
  ].map((b, i) => ({ ...b, reference: 'QA-' + i, units:[{...b.units[0],type:published.id,name:published.name}] }));
  const responses = await Promise.all([ctx.invoke(), ctx.invoke()]);
  assert.ok(responses.every(r => r.status === 200));
  const messages = [...ctx.claimed.values()];
  assert.deepEqual(messages.map(m => m.kind).sort(), ['arrival','expired','pending','reminder','review','thanks','upcoming']);
  assert.equal(ctx.sent.length, 7);
  assert.equal(ctx.finished.length, 7);
  for (const m of messages) {
    const mail = ctx.sent.find(s => s.tags[0].value === m.id);
    assert.deepEqual(mail?.to, [mailbox]);
    assert.equal(mail?.subject, '[TEST] ' + m.subject);
    assert.ok(mail?.html.includes(m.reference));
    assert.ok(mail.html.includes('src="cid:room-0"'));
    assert.ok(mail.attachments.some(file => file.content_id === 'room-0'));
    assert.deepEqual(ctx.finished.find(f => f.p_id === m.id)?.p_result, { status: 'accepted', providerId: provider });
  }
}));

Deno.test('paused or stale bookings, missing addresses and batch limit never leak mail', () => sandbox(async ctx => {
  ctx.excluded = ['upcoming'];
  assert.deepEqual(await (await ctx.invoke()).json(), { processed: 0, errors: 0 });
  ctx.excluded = [];
  ctx.loseClaim = true;
  assert.deepEqual(await (await ctx.invoke()).json(), { processed: 0, errors: 0 });
  ctx.loseClaim = false;
  ctx.bookings = Array.from({ length: 11 }, (_, i) => ({
    ...booked, reference: String(i), guest: { ...booked.guest, email: '' },
  }));
  assert.deepEqual(await (await ctx.invoke()).json(), { processed: 10, errors: 0 });
  assert.equal(ctx.claimed.size, 10);
  assert.ok([...ctx.claimed.values()].every(msg => msg.status === 'skipped'));
  assert.equal(ctx.sent.length, 0);
}));

Deno.test('rejections, uncertain responses and lost writes return a failed batch', () => sandbox(async ctx => {
  for (const [code, status] of [[422, 'failed'], [503, 'unknown'], [200, 'accepted']] as const) {
    ctx.failSave = code === 200;
    ctx.providerStatus = code;
    ctx.bookings = [{ ...booked, reference: 'QA-' + code }];
    const response = await ctx.invoke();
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { processed: 1, errors: 1 });
    assert.equal(ctx.finished.at(-1)?.p_result.status, status);
  }
}));
