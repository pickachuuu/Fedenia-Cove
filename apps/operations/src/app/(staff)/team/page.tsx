import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireStaffSession } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { StaffTile } from '../staff-tile';
import styles from './team-layout.module.css';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage() {
  const session = await requireStaffSession();
  if (session.role !== 'resort_admin') redirect('/');

  return (
    <section className={page.page} aria-labelledby="team-heading">
      <h1 id="team-heading" className={page.title}>Team</h1>

      <div className={`${page.grid} ${styles.board}`}>
        <StaffTile label="Employees" className={styles.employees} />
        <StaffTile label="Invite staff" className={styles.invite} />
        <StaffTile label="Pending invitations" className={styles.invitations} />
      </div>
    </section>
  );
}
