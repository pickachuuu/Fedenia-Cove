import 'server-only';

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createRequestClient, getAuthConfig } from './supabase';

type StaffRole = 'resort_admin' | 'reservations_staff';
type StaffAccess = { role: StaffRole } | { role: null; failure: 'unconfirmed' | 'membership' | 'unavailable' };

export async function checkStaffAccess(supabase: SupabaseClient, user: User, propertyId: string): Promise<StaffAccess> {
  if (user.is_anonymous) return { role: null, failure: 'membership' };
  if (!user.email_confirmed_at) return { role: null, failure: 'unconfirmed' };

  const { data, error } = await supabase
    .from('staff_memberships')
    .select('role')
    .eq('user_id', user.id)
    .eq('property_id', propertyId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    console.error('Operations staff membership lookup failed', { code: error.code });
    return { role: null, failure: 'unavailable' };
  }

  if (data?.role !== 'resort_admin' && data?.role !== 'reservations_staff') return { role: null, failure: 'membership' };
  return { role: data.role };
}

export async function getStaffSession() {
  const config = getAuthConfig();
  if (!config) return null;

  const supabase = await createRequestClient(config);
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;

  const { role } = await checkStaffAccess(supabase, user, config.propertyId);
  return role ? { role, actor: user.email ?? user.id } : null;
}
