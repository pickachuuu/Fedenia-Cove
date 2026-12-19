import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import type { StaffPermission, StaffRole } from './staff-permissions.ts';
import type { TeamMember } from './team-types.ts';

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class TeamError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type TeamContext = { actor: string; role: StaffRole; admin: SupabaseClient; propertyId: string; actorId: string; permissions: readonly StaffPermission[] };

type StaffHandler = (request: Request, context: TeamContext) => Promise<object>;

export function teamEndpoint(handler: StaffHandler) {
  return staffEndpoint(async (request, context) => {
    if (!context.permissions.includes('team.view')) throw new TeamError(403, 'You don’t have permission to view Team.');
    return handler(request, context);
  });
}

export function staffEndpoint(handler: StaffHandler) {
  return async (request: Request) => {
    const headers = { 'Cache-Control': 'no-store' };
    try {
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
      }
      const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) throw new TeamError(401, 'Sign in to access Operations.');

      const url = Deno.env.get('SUPABASE_URL');
      const keys: { default?: string } = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
      const key = keys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      const propertyId = Deno.env.get('OPERATIONS_PROPERTY_ID')?.trim();
      if (!url || !key || !propertyId || !uuidPattern.test(propertyId)) {
        throw new Error('Staff Edge Function configuration is missing.');
      }
      const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: { user }, error: authError } = await admin.auth.getUser(token);
      if (authError || !user) {
        if (authError && (!authError.status || authError.status >= 500)) throw authError;
        throw new TeamError(401, 'Sign in to access Operations.');
      }
      if (user.is_anonymous || !user.email_confirmed_at) {
        throw new TeamError(403, 'A confirmed staff account is required.');
      }

      const { data: membership, error } = await admin.rpc('staff_role_for_member', {
        p_property_id: propertyId,
        p_user_id: user.id,
      }).maybeSingle<{ role: StaffRole; permissions: StaffPermission[] }>();
      if (error) throw error;
      if (!membership) throw new TeamError(403, 'Active staff access is required.');
      const { permissions } = membership;

      const result = await handler(request, { admin, propertyId, actorId: user.id, role: membership.role, actor: user.email ?? user.id, permissions });
      if (result instanceof Blob) {
        return new Response(result, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } });
      }
      return Response.json(result, { headers });
    } catch (error) {
      if (error instanceof TeamError) {
        return Response.json({ error: error.message }, { status: error.status, headers });
      }
      console.error('Staff request failed', error instanceof Error ? error.name : 'database error');
      return Response.json({ error: 'Staff data is temporarily unavailable. Try again.' }, { status: 500, headers });
    }
  };
}

export async function readAll<T>(fetchPage: (from: number, to: number) =>
  PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const size = 100;
  const rows: T[] = [];
  for (let offset = 0; ; offset += size) {
    const { data, error } = await fetchPage(offset, offset + size - 1);
    if (error) throw error;
    if (!data) throw new Error('Team query did not return rows.');
    rows.push(...data);
    if (data.length < size) return rows;
  }
}

type Membership = { user_id: string; role: StaffRole; is_active: boolean };

export async function readRoster(admin: SupabaseClient, propertyId: string): Promise<TeamMember[]> {
  const memberships = await readAll<Membership>((from, to) => admin.from('staff_memberships')
    .select('user_id, role, is_active').eq('property_id', propertyId)
    .order('user_id').range(from, to));
  const members: TeamMember[] = [];

  // Keep Auth Admin requests bounded while loading the directory.
  const batchSize = 10;
  for (let index = 0; index < memberships.length; index += batchSize) {
    const batch = await Promise.all(memberships.slice(index, index + batchSize).map(async (membership) => {
      const { data: { user }, error } = await admin.auth.admin.getUserById(membership.user_id);
      // An account can be removed after the membership query.
      if (error?.status === 404) return null;
      if (error) throw error;
      if (!user) return null;
      const displayName = [user.user_metadata?.full_name, user.user_metadata?.name]
        .find((name): name is string => typeof name === 'string' && name.trim().length > 0);
      return {
        id: membership.user_id,
        name: displayName?.trim() ?? null,
        email: user.email ?? null,
        role: membership.role,
        isActive: membership.is_active,
      };
    }));
    members.push(...batch.filter((member) => member !== null));
  }
  return members;
}
