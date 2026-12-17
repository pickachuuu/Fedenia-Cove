import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata: Metadata = { title: 'Guests' };

export default async function GuestsPage() {
  await requireStaffPage('/guests');
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
