import { z } from 'zod';
import { staffEndpoint, TeamError } from '../_shared/team.ts';
import { configuration, api, refund } from '../_shared/payments/provider.ts';
import { Payments } from '../_shared/payments/service.ts';
import type { PaymentReport } from '../_shared/payments/types.ts';

const id = z.string().regex(/^[\w-]{1,150}$/);
const request = z.object({
  day: z.iso.date(),
  action: z.discriminatedUnion('op', [
    z.strictObject({ op: z.literal('report') }),
    z.strictObject({ op: z.literal('resolve'), id, outcome: z.string().trim().min(3).max(500) }),
    z.strictObject({
      op: z.literal('allocate'),
      id,
      allocations: z.record(z.string().regex(/^WEB-[A-F0-9]{20}$/), z.int().nonnegative()),
    }),
    z.strictObject({ op: z.literal('verify'), id }),
    z.strictObject({ op: z.literal('settle'), reference: z.string().trim().min(1).max(120), amount: z.int() }),
  ]),
});

Deno.serve(
  staffEndpoint(async (req, { admin, propertyId, actorId, role, permissions }) => {
    if (!permissions.includes('reservations.view')) throw new TeamError(403, 'Reservations access required.');
    const parsed = request.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new TeamError(400, 'Invalid payment request.');
    const { day, action } = parsed.data;
    const authorized = role === 'resort_admin' && permissions.includes('reservations.record_payment');
    if (action.op !== 'report' && !authorized) throw new TeamError(403, 'Resort Admin access required.');
    const config = configuration();
    const service = new Payments(admin, propertyId, config);
    const report = async () => {
      const { data, error } = await admin.rpc('payment_report', {
        p_property_id: propertyId,
        p_scope: config.scope,
        p_day: day,
      });
      if (error || !data) throw new TeamError(503, 'Payments unavailable.');
      return data as PaymentReport;
    };
    if (action.op === 'verify') {
      // Only inspect refunds on payments already associated with this property.
      const prior = (await report()).payments.find((p) => p.id === action.id);
      if (!prior) throw new TeamError(404, 'Payment not found.');
      const resource = await api(config, 'v1/payments/' + action.id);
      if (
        resource.id !== action.id ||
        resource.attributes.livemode !== false ||
        resource.attributes.amount !== prior.amount ||
        resource.attributes.currency !== prior.currency
      )
        throw new TeamError(409, 'Payment details differ.');
      for (const item of resource.attributes.refunds ?? []) {
        const r = refund(item);
        if (r.payment !== prior.id) throw new TeamError(409, 'Refund details differ.');
        const event = 'verify:' + r.id + ':' + r.status + ':' + r.at;
        await service.enqueue(event, r);
        await service.process(event);
      }
    } else if (action.op !== 'report') {
      if (!(await service.store(action.op, { ...action, actor: actorId, day })))
        throw new TeamError(409, 'Refresh this payment.');
    }
    const data = await report();
    if (!authorized) {
      delete data.settlement;
      for (const p of data.payments) {
        delete p.fee;
        delete p.net;
        delete p.actor_id;
        for (const f of p.refunds) delete f.actor_id;
      }
    }
    return { ...data, admin: authorized };
  })
);
