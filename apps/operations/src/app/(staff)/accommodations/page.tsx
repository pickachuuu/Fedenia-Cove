import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { RoomsBoard } from './rooms-board';

export const metadata: Metadata = { title: 'Spaces' };

export default async function AccommodationsPage({ searchParams }: { searchParams: Promise<{ available?: string }> }) {
  const available = (await searchParams).available === 'today';
  const session = await requireStaffPage('/accommodations');

  return (
    <section className={page.page} aria-labelledby="rooms-heading">
      <RoomsBoard key={String(available)} availableToday={available} canManage={session.role === 'resort_admin'} />
    </section>
  );
}
