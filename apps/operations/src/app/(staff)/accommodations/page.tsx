import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { StaffTile } from '../staff-tile';
import styles from './accommodations-layout.module.css';

export const metadata: Metadata = { title: 'Rooms' };

const metrics = ['Total rooms', 'In service', 'Under maintenance', 'Out of service'];

export default async function AccommodationsPage() {
  await requireStaffPage('/accommodations');

  return (
    <section className={page.page} aria-labelledby="rooms-heading">
      <h1 id="rooms-heading" className={page.title}>Rooms</h1>

      <div className={`${page.grid} ${styles.board}`}>
        <section className={`${page.grid} ${styles.metrics}`} aria-label="Room stats">
          {metrics.map((label) => <StaffTile key={label} label={label} compact />)}
        </section>
        <StaffTile label="Room types" className={styles.roomTypes} />
        <StaffTile label="Booking availability" className={styles.availability} />
        <StaffTile label="Maintenance" className={styles.maintenance} />
      </div>
    </section>
  );
}
