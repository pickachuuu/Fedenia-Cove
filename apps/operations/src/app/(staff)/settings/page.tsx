import { notFound } from 'next/navigation';
import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata = { title: 'Resort settings' };

export default async function SettingsPage() {
  const session = await requireStaffPage('/settings');
  if (session.role !== 'resort_admin') notFound();
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
