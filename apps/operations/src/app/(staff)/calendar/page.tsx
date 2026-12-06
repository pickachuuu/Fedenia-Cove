import type { Metadata } from 'next';
import { requireStaffSession } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { StaffTile } from '../staff-tile';
import styles from './calendar-layout.module.css';

export const metadata: Metadata = { title: 'Calendar' };

export default async function CalendarPage() {
  await requireStaffSession();

  return (
    <section className={page.page} aria-labelledby="calendar-heading">
      <h1 id="calendar-heading" className={page.title}>Calendar</h1>

      <div className={`${page.grid} ${styles.board}`}>
        <StaffTile label="Calendar controls" className={styles.controls} compact />
        <StaffTile label="Weekly availability" className={styles.availability} />
        <StaffTile label="Selected night" className={styles.details} />
      </div>
    </section>
  );
}
