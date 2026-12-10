import { redirect } from 'next/navigation';
import { requireStaffPage } from '../../../lib/require-staff-session';

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ reference?: string | string[] }> }) {
  await requireStaffPage('/calendar');
  const { reference } = await searchParams;
  const query = new URLSearchParams({ view: 'calendar' });
  if (typeof reference === 'string') query.set('reference', reference);
  redirect(`/reservations?${query}`);
}
