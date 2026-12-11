import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

export function isStaffInviteToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,256}$/.test(value);
}

export async function checkStaffInvitation(supabase: SupabaseClient, propertyId: string) {
  const { data, error } = await supabase.rpc('can_complete_staff_onboarding', { p_property_id: propertyId });
  if (error) {
    console.error('Operations staff invitation lookup failed', { code: error.code });
    return 'unavailable';
  }
  return data === true ? 'pending' : 'missing';
}
