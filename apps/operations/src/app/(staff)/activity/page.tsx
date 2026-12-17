import { activityAccess } from '../../../../../../supabase/functions/_shared/activity';
import { requireStaffPage } from '../../../lib/require-staff-session';
import { previewId } from '../../../lib/temporary-workspace';
import page from '../staff-page.module.css';
import { ActivityLog } from './activity-log';

export const metadata = { title: 'Activity log' };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const session = await requireStaffPage('/activity');
  const preview = await previewId();
  const personal = !activityAccess(session.permissions).length;
  const canViewBookings = session.permissions.includes('reservations.view');
  const canViewGlobal = canViewBookings && session.permissions.includes('activity.view_operations') &&
    (process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true');
  const requested = (await searchParams).scope;
  const scope = personal || requested === 'mine' ? 'mine' : requested === 'global' && canViewGlobal ? 'global' : 'all';
  const accessKey = JSON.stringify([session.actor, session.permissions]);
  return (
    <section className={page.page} aria-labelledby="activity-title">
      <h1 className={page.title} id="activity-title">{personal ? 'My activity' : 'Activity log'}</h1>
      <ActivityLog key={JSON.stringify([accessKey, preview, scope])} accessKey={accessKey} preview={preview} personal={personal}
        scope={scope} canViewGlobal={canViewGlobal} canViewBookings={canViewBookings} />
    </section>
  );
}
