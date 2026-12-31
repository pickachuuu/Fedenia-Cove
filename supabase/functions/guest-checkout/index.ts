import { continuity, notice } from '../_shared/demo/continuity.ts';
import { demoCatalog } from '../_shared/demo/commerce.ts';
import { accessEmail, management, manage, digest } from './manage.ts';
import { commitWithConfirmation, sendTestConfirmation } from '../_shared/demo/resend.ts';
import { emailMedia } from '../_shared/demo/email-media.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { timingSafeEqual } from 'node:crypto';
import { today } from '@internationalized/date';
import { checkout, command } from './checkout.ts';

const reply = (body: object, status = 200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const unavailable = () => reply({error:'Could not verify checkout. Retry this request.'},503);

Deno.serve(async req => {
  if (Deno.env.get('PAYMONGO_MODE')) return reply({error:'The checkout simulator is disabled.'},403);
  const key = Deno.env.get('DEMO_CHECKOUT_KEY');
  const bytes = new TextEncoder();
  const supplied = bytes.encode(req.headers.get('X-Demo-Key') ?? '');
  if (!key || req.method !== 'POST' || supplied.length !== bytes.encode(key).length ||
    !timingSafeEqual(supplied,bytes.encode(key))) return reply({error:'Demo access required.'},403);
  try {
    const body = await req.json().catch(() => null);
    const input = command.safeParse(body);
    const guest = management.safeParse(body);
    if (!input.success && !guest.success) return reply({error:'Check the guest details, dates and rooms.'},400);
    const property = Deno.env.get('OPERATIONS_PROPERTY_ID');
    const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!property || !secret) return unavailable();
    const admin = createClient(Deno.env.get('SUPABASE_URL')!,secret,{auth:{persistSession:false,autoRefreshToken:false}});
    const ids = {p_property_id:property,p_actor_id:'00000000-0000-4000-8000-000000000001'};
    const service = await continuity(admin,property,null)({action:'status'});
    if (service.paused) return reply({error:notice(service)},503);
    const action=guest.data;
    if (action?.action==='lookup' || action?.action==='redeem') {
      const session=crypto.randomUUID();
      const issue=action.action==='lookup';
      const token=issue ? crypto.randomUUID() : action.token;
      const {data:reference,error}=await admin.rpc('demo_guest_access',{p_property_id:property,p_digest:await digest(token),
        ...(issue ? {p_action:'issue',p_reference:action.reference,p_email:action.email} : {p_action:'redeem',p_session:await digest(session)})});
      if (error) return unavailable();
      if (!issue) return reference ? reply({session}) : reply({error:'This link expired or was already used.'},409);
      // The issue RPC returns a reference only for a matching website booking and email.
      if (reference) {
        const mailbox = action.email;
        const origin=Deno.env.get('DEMO_WEBSITE_ORIGIN') ?? 'http://localhost:4321';
        const message={id:crypto.randomUUID(),guestId:'access',reference,actor:'Website',at:new Date().toISOString(),
          status:'pending' as const,origin:'automatic' as const,recipient:mailbox,testRecipient:mailbox,
          ...accessEmail(reference, origin, token)};
        const delivery=sendTestConfirmation(message,Deno.env.get('RESEND_BOOKINGS_API_KEY'),mailbox);
        const runtime=(globalThis as {EdgeRuntime?:{waitUntil(p:Promise<unknown>):void}}).EdgeRuntime;
        if (runtime) runtime.waitUntil(delivery);
        else await delivery;
      }
      return reply({sent:true});
    }
    for (let attempt=0;attempt<3;attempt++) {
      const {data,error} = await admin.rpc('read_operations_demo',ids);
      if (!data || error) return unavailable();
      const day=today('Asia/Manila').toString();
      const access=action && 'token' in action ? await admin.rpc('demo_guest_access',{
        p_property_id:property,p_action:'read',p_digest:await digest(action.token)}) : undefined;
      if (access?.error) return unavailable();
      if (data.policy) data.policy.catalog = demoCatalog(data.policy.catalog);
      const change=action ? manage(action,data,day,access?.data) : await checkout(input.data!,data,day);

      if ('error' in change) return reply(change,409);
      if (!('changes' in change) || !change.changes) return reply(change.result);
      const messages = change.changes.communications;
      const recipient = messages[0]?.recipient;
      if (messages.some(message => message.recipient !== recipient)) return unavailable();
      const { committed } = await commitWithConfirmation(messages,
        Deno.env.get('RESEND_BOOKINGS_API_KEY'), recipient,
        async () => {
          const saved = await admin.rpc('save_operations_demo',{...ids,p_version:data.version,
            p_action:action?'guest-request':'website-checkout',p_changes:change.changes});
          if (saved.error?.code === '40001') return false;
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
