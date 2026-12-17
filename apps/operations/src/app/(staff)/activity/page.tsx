import { requireStaffPage } from '../../../lib/require-staff-session';

export const metadata = { title: 'Activity log' };

export default async function ActivityPage() {
  await requireStaffPage('/activity');
  return null;
}
