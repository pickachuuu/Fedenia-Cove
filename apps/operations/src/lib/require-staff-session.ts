import 'server-only';

import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getStaffSession } from './staff-session';

export const requireStaffSession = cache(async () => {
  const session = await getStaffSession();
  if (!session) redirect('/login');
  return session;
});
