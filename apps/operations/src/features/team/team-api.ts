import 'server-only';

import { FunctionsHttpError } from '@supabase/supabase-js';
import { createRequestClient, getAuthConfig } from '../../lib/supabase';
import type { TeamAction } from './types';

type TeamResult<T> = { data: T } | { error: string };

export async function invokeTeam<T>(functionName: 'team-list' | 'team-update', body?: TeamAction): Promise<TeamResult<T>> {
  const unavailable = 'Team is temporarily unavailable. Try again.';
  const config = getAuthConfig();
  if (!config) return { error: unavailable };

  const client = await createRequestClient(config);
  // The route or action has verified the caller. The Edge Function independently verifies this token.
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { error: 'Your session has expired. Sign in again to access Team.' };
  const { data, error } = await client.functions.invoke<T>(functionName, {
    body,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });

  if (error instanceof FunctionsHttpError) {
    const response: unknown = await error.context.json().catch(() => null);
    if (response && typeof response === 'object' && 'error' in response && typeof response.error === 'string') {
      return { error: response.error };
    }
  }
  return error || !data ? { error: unavailable } : { data };
}
