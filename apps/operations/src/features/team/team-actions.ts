'use server';

import { revalidatePath } from 'next/cache';
import { requireStaffSession } from '../../lib/require-staff-session';
import { invokeTeam } from './team-api';
import type { TeamAction } from './types';

export async function updateTeam(change: TeamAction): Promise<string | null> {
  const session = await requireStaffSession();
  if (session.role !== 'resort_admin') return 'Resort Admin access is required.';

  const result = await invokeTeam<{ ok: true }>('team-update', change);
  if ('error' in result) return result.error;

  revalidatePath('/team');
  return null;
}
