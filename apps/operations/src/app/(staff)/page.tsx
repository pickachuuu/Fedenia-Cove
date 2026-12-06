import type { Metadata } from 'next';
import { requireStaffSession } from '../../lib/require-staff-session';
import { DashboardLayout } from './dashboard-layout';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const session = await requireStaffSession();
  return <DashboardLayout canManageTeam={session.role === 'resort_admin'} />;
}
