import { continuity, notice } from '../_shared/demo/continuity.ts';
import { demoCatalog } from '../_shared/demo/commerce.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { today } from '@internationalized/date';
import { calendarQuery, guestAvailability, searchDates, unavailableArrivals } from './catalog.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey',
  'Cache-Control': 'no-store',
};
const fail = (status: number) => Response.json({ error: 'Availability unavailable.' }, { status, headers });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'GET') return fail(405);
  try {
    const params = new URL(request.url).searchParams;
    const calendar = calendarQuery(params);
    const dates = searchDates(params, today('Asia/Manila').toString());
    const health = params.has('health');
    if (!health && !dates && !calendar) return fail(400);
    const property = Deno.env.get('OPERATIONS_PROPERTY_ID')?.trim();
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!property || !key) return fail(503);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const service = await continuity(admin,property,null)({action:'status'});
    if (health) return Response.json(service,{headers});
    const { data, error } = await admin.rpc('read_operations_demo', { p_property_id: property, p_actor_id: null });
    if (error || !data) return fail(503);
    if (calendar) {
      if (service.paused) return fail(503);
      const unavailable = unavailableArrivals(data, calendar);
      return unavailable ? Response.json({ unavailable }, { headers }) : fail(404);
    }
    if (!dates) return fail(400);
    if (data.policy) data.policy.catalog = demoCatalog(data.policy.catalog);
    const result = guestAvailability(data, dates, Deno.env.get('SUPABASE_URL')!);
    return Response.json({ ...result, maintenance: notice(service), ...(service.paused ? { restriction: notice(service) } : {}) }, { headers });
  } catch {
    return fail(503);
  }
});
