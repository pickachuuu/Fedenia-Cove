import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { bucket, photoPath } from '../_shared/demo/photo-storage.ts';
import { servePhoto } from './serve.ts';

Deno.serve(request => {
  const property = Deno.env.get('OPERATIONS_PROPERTY_ID')?.trim();
  const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!property || !key) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return servePhoto(request, {
    async roomFor(id) {
      const { data, error } = await admin.rpc('demo_guest_photo_room', { p_property_id: property, p_id: id });
      if (error) throw error;
      return data;
    },
    async download(id, size) {
      const { data, error } = await admin.storage.from(bucket).download(photoPath(property, id, size));
      if (error) throw error;
      return data;
    },
  });
});
