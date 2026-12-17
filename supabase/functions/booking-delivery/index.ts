import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { receive } from './handler.ts';

// The shared demo originally provisioned the name without its final T.
const signingSecret = Deno.env.get('RESEND_BOOKING_WEBHOOK_SECRET')?.trim()
  || Deno.env.get('RESEND_BOOKING_WEBHOOK_SECRE')?.trim();

Deno.serve(request => receive(request, signingSecret, async event => {
  const url = Deno.env.get('SUPABASE_URL');
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const key = keys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const property = Deno.env.get('OPERATIONS_PROPERTY_ID')?.trim();
  if (!url || !key || !property) return false;
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc('record_booking_delivery', { p_property_id: property, ...event });
  return !error && data === true;
}));
