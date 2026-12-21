import { notFound } from 'next/navigation';
import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata = { title: 'Reports' };

export default async function ReportsPage() {
  const session = await requireStaffPage('/reports');
  if (session.role !== 'resort_admin') notFound();
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
