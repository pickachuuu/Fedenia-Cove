import { today } from '@internationalized/date';
import type { Metadata } from 'next';
import { NewReservationButton } from '../../../features/reservations/reservation-preview';
import { requireStaffSession } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { ReservationsBoard } from './reservations-board';
import styles from './reservations-layout.module.css';

export const metadata: Metadata = { title: 'Reservations' };

export default async function ReservationsPage() {
  await requireStaffSession();
  const propertyDate = today('Asia/Manila').toString();
  return (
    <section className={page.page} aria-labelledby="reservations-heading">
      <div className={styles.pageHeading}>
        <h1 id="reservations-heading" className={page.title}>Reservations</h1>
        <NewReservationButton />
      </div>

      <ReservationsBoard propertyDate={propertyDate} />
    </section>
  );
}
