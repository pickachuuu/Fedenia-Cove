import 'server-only';

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { isBuiltInStaffRole, permissionsForStaffRole, staffRoleLabels, type StaffPermission, type StaffRole } from './staff-permissions';
import { createRequestClient, getAuthConfig } from './supabase';

type StaffAccess = { role: StaffRole; label: string; permissions: readonly StaffPermission[] } |
  { role: null; failure: 'unconfirmed' | 'membership' | 'unavailable' };

export async function checkStaffAccess(supabase: SupabaseClient, user: User, propertyId: string): Promise<StaffAccess> {
  if (user.is_anonymous) return { role: null, failure: 'membership' };
  if (!user.email_confirmed_at) return { role: null, failure: 'unconfirmed' };

  const { data, error } = await supabase.rpc('staff_role_for_member', {
    p_property_id: propertyId,
    p_user_id: user.id,
  }).maybeSingle<{ role: StaffRole; label: string; permissions: StaffPermission[] }>();

  if (!error) return data ?? { role: null, failure: 'membership' };
  if (error.code !== 'PGRST202') {
    console.error('Operations staff role lookup failed', { code: error.code });
    return { role: null, failure: 'unavailable' };
  }

  // Keep the built-in accounts working on deployments that predate the role migration.
  const { data: membership, error: legacyError } = await supabase
    .from('staff_memberships')
    .select('role')
    .eq('user_id', user.id)
    .eq('property_id', propertyId)
    .eq('is_active', true)
    .maybeSingle();

  if (legacyError) {
    console.error('Operations staff membership lookup failed', { code: legacyError.code });
    return { role: null, failure: 'unavailable' };
  }

  if (!membership || !isBuiltInStaffRole(membership.role)) return { role: null, failure: 'membership' };
  const { role } = membership;
  return { role, label: staffRoleLabels[role], permissions: permissionsForStaffRole(role) };
}

export async function getStaffSession() {
  const config = getAuthConfig();
  if (!config) return null;

  const supabase = await createRequestClient(config);
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;

  const access = await checkStaffAccess(supabase, user, config.propertyId);
  if (access.role === null) return null;

  const { first_name, given_name, full_name, name } = user.user_metadata ?? {};
  const hasName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  const givenName = [first_name, given_name].find(hasName)?.trim();
  const fullName = [full_name, name].find(hasName)?.trim();
  const firstName = givenName ?? fullName?.split(/\s+/u, 1)[0] ?? null;
  return { ...access, actor: user.email ?? user.id, firstName };
}
