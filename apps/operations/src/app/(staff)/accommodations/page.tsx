import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { StaffTile } from '../staff-tile';
import styles from './accommodations-layout.module.css';

export const metadata: Metadata = { title: 'Accommodations' };

export default async function AccommodationsPage() {
  await requireStaffPage('/accommodations');

  return (
    <section className={page.page} aria-label="Accommodations">
      <div className={`${page.grid} ${styles.board}`}>
        <StaffTile label="Accommodation types" />
        <StaffTile label="Booking availability" />
      </div>
    </section>
  );
}
