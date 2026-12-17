import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata: Metadata = { title: 'Spaces' };

export default async function AccommodationsPage() {
  await requireStaffPage('/accommodations');

  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
