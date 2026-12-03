import 'server-only';

import { createClient } from '@supabase/supabase-js';

export function createBookingSupabaseClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !publishableKey?.startsWith('sb_publishable_')) {
    throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the booking app environment.');
  }

  return createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
