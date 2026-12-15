import { notFound } from 'next/navigation';
import { requireStaffPage } from '../../../../lib/require-staff-session';
import page from '../../staff-page.module.css';
import { ResortSettings } from './resort-settings';

export const metadata = { title: 'Resort settings' };

export default async function SettingsPage() {
  const session = await requireStaffPage('/accommodations');
  if (session.role !== 'resort_admin') notFound();
  return <section className={page.page} aria-labelledby="settings-heading">
    <h1 className={page.title} id="settings-heading">Resort settings</h1>
    <ResortSettings />
  </section>;
}
