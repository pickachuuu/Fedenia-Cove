import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { RoomsBoard } from './rooms-board';

export const metadata: Metadata = { title: 'Rooms' };

export default async function AccommodationsPage() {
  const session = await requireStaffPage('/accommodations');

  return (
    <section className={page.page} aria-labelledby="rooms-heading">
      <RoomsBoard canManage={session.role === 'resort_admin'} />
    </section>
  );
}
