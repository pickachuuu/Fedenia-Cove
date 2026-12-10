import type { Metadata } from 'next';
import { requireStaffPage } from '../../lib/require-staff-session';
import { DashboardLayout } from './dashboard-layout';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const session = await requireStaffPage('/');
  return <DashboardLayout permissions={session.permissions} />;
}
