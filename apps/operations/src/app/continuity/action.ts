'use server';

import { getAuthConfig, createRequestClient } from '../../lib/supabase';
import { previewId } from '../../lib/temporary-workspace';

export async function control(continuity:Record<string,unknown>) {
  const config=getAuthConfig();
  if (!config || await previewId() || (process.env.NODE_ENV!=='development' && process.env.OPERATIONS_PREVIEW_RESERVATIONS!=='true'))
    throw new Error('Shared demo required');
  const client=await createRequestClient(config);
  const {data:{session}}=await client.auth.getSession();
  if (!session) throw new Error('Sign in again');
  const {data,error}=await client.functions.invoke('operations-demo',{
    body:{continuity},headers:{Authorization:'Bearer '+session.access_token},
  });
  if (error || !data || data.error) throw new Error('Could not confirm the operation.');
  return data;
}
