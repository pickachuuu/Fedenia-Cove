import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { staffPagePermissions } from './staff-permissions';
import { getStaffSession } from './staff-session';

export const requireStaffSession = cache(async () => {
  const session = await getStaffSession();
  if (!session) redirect('/login');
  return session;
});

export async function requireStaffPage(path: keyof typeof staffPagePermissions) {
  const session = await requireStaffSession();
  if (!session.permissions.includes(staffPagePermissions[path])) {
    const firstAllowedPage = Object.entries(staffPagePermissions).find(([, permission]) => session.permissions.includes(permission));
    if (firstAllowedPage) redirect(firstAllowedPage[0]);
    notFound();
  }
  return session;
}
