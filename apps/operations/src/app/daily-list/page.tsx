import { notFound } from 'next/navigation';
import { requireStaffSession } from '../../lib/require-staff-session';
import { LoadErrorState } from '../../components/load-error-state';
import { control } from '../continuity/action';
import { Daily } from './panels';

export const dynamic = 'force-dynamic';

export default async function DailyList() {
  const { permissions } = await requireStaffSession();
  if (!permissions.includes('reservations.view') || !permissions.includes('guests.view')) notFound();
  const sheet = await control({ action: 'manifest' }).catch(() => null);
  return sheet ? <Daily sheet={sheet} /> : <LoadErrorState title="Couldn’t verify the daily list"
    description="Use the latest secure paper copy and contact the duty manager." />;
}
