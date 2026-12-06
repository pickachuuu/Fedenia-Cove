import styles from './dashboard-layout.module.css';
import page from './staff-page.module.css';
import { StaffTile } from './staff-tile';

const metrics = ['Arrivals today', 'Departures today', 'Available tonight', 'Deposits due'];

export function DashboardLayout({ canManageTeam }: { canManageTeam: boolean }) {
  return (
    <section className={page.page} aria-labelledby="dashboard-heading">
      <h1 id="dashboard-heading" className={page.title}>Dashboard</h1>

      <div className={`${page.grid} ${styles.board}`}>
        <section className={`${page.grid} ${styles.metrics}`} aria-label="Daily summary">
          {metrics.map((label) => <StaffTile key={label} label={label} compact />)}
        </section>

        <StaffTile label="Upcoming arrivals" className={styles.arrivals} />
        <StaffTile label="Availability for the next 7 nights" className={styles.availability} />
        <StaffTile label="Deposits to collect" className={styles.deposits} />
        {canManageTeam ? <StaffTile label="Staff access" className={styles.team} /> : null}
      </div>
    </section>
  );
}
