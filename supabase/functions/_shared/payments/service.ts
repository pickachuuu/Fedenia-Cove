import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { changes } from '../../guest-checkout/checkout.ts';
import { demoCatalog } from '../demo/commerce.ts';
import type { Reservation } from '../demo/preview-data.ts';
import type { Communication } from '../demo/communications.ts';
import { configuredMailbox, sendTestConfirmation } from '../demo/resend.ts';
import { emailMedia, mailRooms } from '../demo/email-media.ts';
import { api, charges, configuration, hostedUrl, session, type Config, type EventData } from './provider.ts';

export type Attempt = {
  id: string;
  reference: string;
  amount: number;
  plan: 'full' | 'deposit';
  snapshot: Reservation[];
  deadline: string;
  created_at: string;
  session_id: string | null;
  checkout_url: string | null;
  request: object;
  state: 'creating' | 'open' | 'closing' | 'expired' | 'paid' | 'review';
  review?: { amount: number; closed: boolean };
};
export const websiteActor = '00000000-0000-4000-8000-000000000001';
export function payments() {
  const property = Deno.env.get('OPERATIONS_PROPERTY_ID');
  const serviceKey =
    JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!property || !serviceKey) throw Error('Missing configuration');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return new Payments(admin, property, configuration());
}

export function queueMail(messages: Communication[]) {
  const mailbox = configuredMailbox(Deno.env.get('BOOKING_TEST_RECIPIENT'));
  for (const m of messages)
    if (m.status === 'simulated' && mailbox) {
      m.status = 'pending';
      m.testRecipient = mailbox;
    }
}

export class Payments {
  admin: SupabaseClient;
  property: string;
  config: Config;
  constructor(admin: SupabaseClient, property: string, config: Config) {
    this.admin = admin;
    this.property = property;
    this.config = config;
  }
  async store<T = boolean>(op: string, input: object = {}): Promise<T> {
    const { data, error } = await this.admin.rpc('payment_store', {
      p_property_id: this.property,
      p_scope: this.config.scope,
      p_input: { ...input, op },
    });
    if (error) throw Error('Payment store ' + op + ' ' + error.code);
    return data;
  }
  async read() {
    const { data, error } = await this.admin.rpc('read_operations_demo', {
      p_property_id: this.property,
      p_actor_id: websiteActor,
    });
    if (error || !data) throw Error('Property unavailable');
    if (data.policy) data.policy.catalog = demoCatalog(data.policy.catalog);
    return data;
  }
  async attach(a: Attempt) {
    // Only replay identical persisted creates inside PayMongo's idempotency window.
    if (Date.now() - Date.parse(a.created_at) > 23 * 3600000) throw Error('Manual session lookup required');
    const resource = await api(this.config, 'v2/checkout_sessions', a.request, a.id);
    const parsed = session.safeParse(resource);
    if (!parsed.success) throw Error('Unrecognized checkout response');
    const s = parsed.data;
    await this.store('attach', { id: a.id, session: s.id, url: hostedUrl(s, a.id) });
    return await this.store<Attempt>('attempt', { id: a.id });
  }
  async enqueue(id: string, payload: EventData) {
    await this.store('enqueue', { id, payload });
  }
  async process(id: string) {
    const event = await this.store<EventData>('event', { id });
    if (!event.kind) return;
    if (event.kind === 'refund') return await this.store('refund', { id });
    const attempt = await this.store<Attempt>('attempt', { session: event.session });
    for (let n = 0; n < 3; n++) {
      const state = await this.read();
      let update;
      if (attempt.state === 'open') {
        const records: Reservation[] = [];
        for (const item of attempt.snapshot) {
          const r: Reservation = state.reservations.find((r: Reservation) => r.reference === item.reference);
          if (!r || r.status !== 'pending' || r.deposits.length) break;
          const amount = attempt.plan === 'full' ? item.total : item.deposit;
          const at = new Date().toISOString();
          records.push({
            ...r,
            status: 'confirmed',
            emailScheduleStartedAt: at,
            holdUntil: undefined,
            deposits: amount
              ? [
                  {
                    at: event.at,
                    amount,
                    provider: 'paymongo',
                    method: event.method,
                    paymentReference: 'PM:' + event.id + ':' + r.reference,
                  },
                ]
              : [],
            activity: [
              { actor: 'PayMongo', at, message: 'Payment verified · ' + event.method + ' · ' + event.id },
              ...r.activity,
            ],
          });
        }
        if (records.length === attempt.snapshot.length) {
          update = changes(records, 'Verified PayMongo payment', undefined, 'PayMongo').changes;
          queueMail(update.communications);
        }
      }
      if (await this.store('apply', { id, version: state.version, changes: update })) return true;
      if (!attempt.id) return false;
    }
    return false;
  }
  async check(a: Attempt) {
    if (!a.session_id) {
      if (!this.config.enabled) return;
      a = await this.attach(a);
    }
    const path = 'v1/checkout_sessions/' + encodeURIComponent(a.session_id!);
    const s = session.parse(await api(this.config, path));
    if (s.id !== a.session_id) throw Error('Session mismatch');
    const paid = charges(s);
    for (const p of paid) {
      const id = 'reconcile:' + p.id;
      await this.enqueue(id, p);
      await this.process(id);
    }
    if (paid.length) return;
    let expired = s.attributes.status === 'expired';
    if (!expired && (a.state === 'closing' || Date.parse(a.deadline) <= Date.now())) {
      // An in-flight payment can reject expiry. Leave it eligible for another retrieval.
      const closed = session.parse(await api(this.config, path + '/expire', {}));
      expired = closed.id === a.session_id && closed.attributes.status === 'expired';
      if (!expired) throw Error('Expiration unconfirmed');
    }
    if (expired && a.state === 'open') await this.releaseExpired(a);
    await this.store('checked', { id: a.id, expired });
  }
  private async releaseExpired(a: Attempt) {
    // A provider can expire a session before the local deadline. Staff edits retire
    // the original attempt, so recheck it after reading the version we will save.
    const state = await this.read();
    const current = await this.store<Attempt>('attempt', { id: a.id });
    if (current.state !== 'open') return;
    const at = new Date().toISOString();
    const records = current.snapshot.map((item) => {
      const r = state.reservations.find((r: Reservation) => r.reference === item.reference) as Reservation | undefined;
      if (!r || r.source !== 'website' || r.status !== 'pending' || r.deposits.length || r.holdUntil !== item.holdUntil)
        throw Error('Hold changed during expiry');
      return {
        ...r, status: 'expired' as const,
        activity: [{actor:'PayMongo', at, message:'Hosted checkout expired'}, ...r.activity],
      };
    });
    const update = changes(records, 'Expired hosted checkout', undefined, 'PayMongo');
    if (!(await this.store('release', {id:a.id, version:state.version, changes:update.changes})))
      throw Error('Retry checkout expiry after concurrent edit');
  }
  async deliver() {
    const rows = await this.store<{ message: Communication; tries: number }[]>('mail');
    const media = rows.some(row => row.message.rooms?.length)
      ? emailMedia(this.admin, this.property, await mailRooms(this.admin, this.property)) : undefined;
    for (const { message, tries } of rows) {
      const outcome = await sendTestConfirmation(
        message,
        Deno.env.get('RESEND_BOOKINGS_API_KEY'),
        configuredMailbox(Deno.env.get('BOOKING_TEST_RECIPIENT')),
        fetch,
        media
      );
      if (tries < 6 && (outcome.status === 'unknown' || (outcome.status === 'failed' && outcome.retryable))) continue;
      await this.store('delivered', { id: message.id, outcome });
    }
  }
  async reconcile() {
    const work = await this.store<{ events: string[]; attempts: Attempt[] }>('work');
    const jobs = [...work.events.map((id) => () => this.process(id)), ...work.attempts.map((a) => () => this.check(a))];
    let failed = 0;
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          try {
            await job();
          } catch {
            failed++;
          }
        }
      })
    );
    // Process confirmations queued by this sweep before releasing the worker.
    await this.deliver();
    if (failed) console.error('Payment work pending retry', failed);
    return { failed };
  }
}

export async function background(work: Promise<unknown>) {
  const task = work.catch(() => console.error('Payment work deferred to scheduler'));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
  else await task;
}
