import { today } from '@internationalized/date';
import type { Metadata } from 'next';
import { requireStaffPage } from '../../../lib/require-staff-session';
import page from '../staff-page.module.css';
import { GuestDirectory } from './guest-directory';

export const metadata: Metadata = { title: 'Guests' };

export default async function GuestsPage() {
  await requireStaffPage('/guests');
  return (
    <section className={page.page} aria-labelledby="guests-heading">
      <h1 id="guests-heading" className={page.title}>Guests</h1>
      <GuestDirectory propertyDate={today('Asia/Manila').toString()} />
    </section>
  );
}
