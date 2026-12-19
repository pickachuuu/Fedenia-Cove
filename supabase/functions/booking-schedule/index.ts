import { emailMedia, mailRooms } from '../_shared/demo/email-media.ts';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { timingSafeEqual } from 'node:crypto';
import { dueEmails, scheduledMessage } from '../_shared/demo/email-templates.ts';
import type { Reservation } from '../_shared/demo/preview-data.ts';
import { configuredMailbox, saveDeliveryResult, sendTestConfirmation } from '../_shared/demo/resend.ts';

Deno.serve(async req => {
  const secret = Deno.env.get('BOOKING_SCHEDULE_KEY');
  const auth = req.headers.get('Authorization');
  const bytes = new TextEncoder();
  const expected = bytes.encode('Bearer ' + secret);
  if (req.method !== 'POST' || !secret || !auth || bytes.encode(auth).length !== expected.length ||
    !timingSafeEqual(bytes.encode(auth), expected)) return new Response(null, { status: 401 });

  const url = Deno.env.get('SUPABASE_URL');
  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const property = Deno.env.get('OPERATIONS_PROPERTY_ID')?.trim();
  const mailbox = configuredMailbox(Deno.env.get('BOOKING_TEST_RECIPIENT'));
  const apiKey = Deno.env.get('RESEND_BOOKINGS_API_KEY');
  if (!url || !key || !property || !mailbox || !apiKey) return new Response(null, { status: 503 });

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const args = { p_property_id: property };
  const { data, error } = await admin.rpc('demo_email_candidates', args);
  if (error) return new Response(null, { status: 503 });
  let media: ReturnType<typeof emailMedia> | undefined;
  let processed = 0;
  let errors = 0;
  for (const { booking, excluded } of data as { booking: Reservation; excluded: string[] }[]) {
    if (processed >= 10) break;
    try {
      const now = Date.now();
      const kind = dueEmails(booking, now).find(item => !excluded.includes(item));
      if (!kind) continue;
      const message = scheduledMessage(kind, booking, now);
      if (message.status === 'simulated') {
        message.status = 'pending';
        message.testRecipient = mailbox;
      }
      const claimed = await admin.rpc('claim_demo_email', { ...args, p_booking: booking, p_message: message });
      if (claimed.error) { errors++; continue; }
      if (!claimed.data) continue;
      processed++;
      if (message.status === 'skipped') continue;
      if (!media && message.rooms?.some(room => guestCatalog.has(room.id))) {
        media = emailMedia(admin, property, await mailRooms(admin, property));
      }
      const outcome = await sendTestConfirmation(message, apiKey, mailbox, fetch, media);
      const saved = await saveDeliveryResult(() => admin.rpc('finish_demo_confirmation', {
        ...args, p_id: message.id, p_result: outcome,
      }));
      if (!saved || outcome.status !== 'accepted') errors++;
      await new Promise(resolve => setTimeout(resolve, 600));
    } catch {
      errors++;
    }
  }
  return Response.json({ processed, errors }, { status: errors ? 503 : 200 });
});
