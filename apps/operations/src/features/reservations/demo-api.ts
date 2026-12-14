'use server';

import { FunctionsHttpError } from '@supabase/supabase-js';
import type { DemoRequest, DemoResponse } from '../../../../../supabase/functions/_shared/demo/commands';
import { createRequestClient, getAuthConfig } from '../../lib/supabase';

export async function requestDemo(body: DemoRequest): Promise<DemoResponse> {
  const config = getAuthConfig();
  if (!config || !(process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true')) {
    return { error: 'The shared demo is disabled.' };
  }
  const client = await createRequestClient(config);
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { error: 'Sign in again to access the shared demo.' };
  const { data, error } = await client.functions.invoke<DemoResponse>('operations-demo', {
    body, headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error instanceof FunctionsHttpError) {
    const response = await error.context.json().catch(() => null);
    if (typeof response?.error === 'string') return { error: response.error };
  }
  if (error || !data) throw new Error('Unable to reach the shared demo.');
  return data;
}
