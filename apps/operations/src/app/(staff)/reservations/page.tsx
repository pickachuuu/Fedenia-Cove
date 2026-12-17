import type { Metadata } from 'next';
import { requireStaffPage, requireStaffSession } from '../../../lib/require-staff-session';

export const metadata: Metadata = { title: 'Reservations' };

export default async function ReservationsPage() {
  const session = await requireStaffSession();
  const canViewRegister = session.permissions.includes('reservations.view');
  if (!canViewRegister && !session.permissions.includes('calendar.view')) await requireStaffPage('/reservations');
  // StaffContent renders the authorized workspace without waiting for this route.
  return null;
}
