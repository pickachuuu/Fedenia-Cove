import { emailMedia } from '../_shared/demo/email-media.ts';
import { commitWithConfirmation } from '../_shared/demo/resend.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { timingSafeEqual } from 'node:crypto';
import { today } from '@internationalized/date';
import { checkout, command } from './checkout.ts';

const reply = (body: object, status = 200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const unavailable = () => reply({error:'Could not verify checkout. Retry this request.'},503);

Deno.serve(async req => {
  const key = Deno.env.get('DEMO_CHECKOUT_KEY');
  const bytes = new TextEncoder();
  const supplied = bytes.encode(req.headers.get('X-Demo-Key') ?? '');
  if (!key || req.method !== 'POST' || supplied.length !== bytes.encode(key).length ||
    !timingSafeEqual(supplied,bytes.encode(key))) return reply({error:'Demo access required.'},403);
  try {
    const input = command.safeParse(await req.json().catch(() => null));
    if (!input.success) return reply({error:'Check the guest details, dates and rooms.'},400);
    const property = Deno.env.get('OPERATIONS_PROPERTY_ID');
    const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!property || !secret) return unavailable();
    const admin = createClient(Deno.env.get('SUPABASE_URL')!,secret,{auth:{persistSession:false,autoRefreshToken:false}});
    const ids = {p_property_id:property,p_actor_id:'00000000-0000-4000-8000-000000000001'};
    for (let attempt=0;attempt<3;attempt++) {
      const {data,error} = await admin.rpc('read_operations_demo',ids);
      if (!data || error) return unavailable();
      const change = await checkout(input.data,data,today('Asia/Manila').toString());
      if ('error' in change) return reply(change,409);
      if (!('changes' in change)) return reply(change.result);
      const { committed } = await commitWithConfirmation(change.changes.communications[0],
        Deno.env.get('RESEND_BOOKINGS_API_KEY'), Deno.env.get('BOOKING_TEST_RECIPIENT'),
        async () => {
          const saved = await admin.rpc('save_operations_demo',{...ids,p_version:data.version,
            p_action:'website-checkout',p_changes:change.changes});
          if (saved.error) throw saved.error;
          return saved.data === true;
        },
        (id, outcome) => admin.rpc('finish_demo_confirmation', {
          p_property_id: property, p_id: id, p_result: outcome,
        }), fetch, emailMedia(admin, property, data.rooms));
      if (committed) return reply(change.result);
    }
    return unavailable();
  } catch { return unavailable(); }
});
