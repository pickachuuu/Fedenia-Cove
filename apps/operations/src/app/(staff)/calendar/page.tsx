import { today } from '@internationalized/date';
import type { Metadata } from 'next';
import { requireStaffSession } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import styles from './calendar-layout.module.css';
import { WeeklyAvailability } from './weekly-availability';

export const metadata: Metadata = { title: 'Calendar' };

export default async function CalendarPage() {
  await requireStaffSession();
  const propertyDate = today('Asia/Manila').toString();

  return (
    <section className={page.page} aria-labelledby="calendar-heading">
      <h1 id="calendar-heading" className={page.title}>Calendar</h1>

      <div className={`${page.grid} ${styles.board}`}>
        <WeeklyAvailability propertyDate={propertyDate} />
      </div>
    </section>
  );
}
