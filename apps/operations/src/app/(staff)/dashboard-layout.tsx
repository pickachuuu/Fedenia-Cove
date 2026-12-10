import type { StaffPermission } from '../../lib/staff-permissions';
import styles from './dashboard-layout.module.css';
import page from './staff-page.module.css';
import { StaffTile } from './staff-tile';

const metrics = [
  { label: 'Arrivals today', permission: 'reservations.view' },
  { label: 'Departures today', permission: 'reservations.view' },
  { label: 'Available tonight', permission: 'calendar.view' },
  { label: 'Deposits due', permission: 'reservations.view' },
] as const;

export function DashboardLayout({ permissions }: { permissions: readonly StaffPermission[] }) {
  const visibleMetrics = metrics.filter(({ permission }) => permissions.includes(permission));
  const canViewReservations = permissions.includes('reservations.view');
  return (
    <section className={page.page} aria-labelledby="dashboard-heading">
      <h1 id="dashboard-heading" className={page.title}>Dashboard</h1>

      <div className={`${page.grid} ${styles.board}`}>
        {visibleMetrics.length ? (
          <section className={`${page.grid} ${styles.metrics}`} aria-label="Daily summary">
            {visibleMetrics.map(({ label }) => <StaffTile key={label} label={label} compact />)}
          </section>
        ) : null}

        {canViewReservations ? <StaffTile label="Upcoming arrivals" className={styles.arrivals} /> : null}
        {permissions.includes('calendar.view') ? <StaffTile label="Availability for the next 7 nights" className={styles.availability} /> : null}
        {canViewReservations ? <StaffTile label="Deposits to collect" className={styles.deposits} /> : null}
        {permissions.includes('team.view') ? <StaffTile label="Staff access" className={styles.team} /> : null}
      </div>
    </section>
  );
}
