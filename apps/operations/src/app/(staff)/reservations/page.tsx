import { today } from '@internationalized/date';
import type { Metadata } from 'next';
import { requireStaffPage, requireStaffSession } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { ReservationsBoard } from './reservations-board';

export const metadata: Metadata = { title: 'Reservations' };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ reference?: string | string[]; filter?: string }> }) {
  const session = await requireStaffSession();
  const canViewRegister = session.permissions.includes('reservations.view');
  if (!canViewRegister && !session.permissions.includes('calendar.view')) await requireStaffPage('/reservations');
  const propertyDate = today('Asia/Manila').toString();
  const { reference, filter } = await searchParams;
  const initialReference = canViewRegister && typeof reference === 'string' ? reference : undefined;
  return (
    <section className={page.page} aria-labelledby="reservations-heading">
      <h1 id="reservations-heading" className={page.title}>Reservations</h1>

      <ReservationsBoard key={JSON.stringify([initialReference, filter])} propertyDate={propertyDate} initialReference={initialReference} />
    </section>
  );
}
