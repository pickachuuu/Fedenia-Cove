import { notFound } from 'next/navigation';
import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata = { title: 'Activities' };

export default async function ActivitiesPage() {
  const session = await requireStaffPage('/activities');
  if (session.role !== 'resort_admin') notFound();
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
