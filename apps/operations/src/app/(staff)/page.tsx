import type { Metadata } from 'next';
import { requireStaffPage } from '../../lib/require-staff-session';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  await requireStaffPage('/');
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
