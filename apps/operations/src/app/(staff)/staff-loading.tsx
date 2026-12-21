'use client';

import { Skeleton } from '@heroui/react/skeleton';
import { useStaffRoute } from './staff-route';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { ReportsSkeleton } from './reports/reports-skeleton';
import { SettingsSkeleton } from './settings/settings-skeleton';
import { StaffMetrics } from './staff-metrics';
import metrics from './staff-metrics.module.css';
import page from './staff-page.module.css';
import styles from './loading.module.css';

function Rows({ count, calendar = false }: { count: number; calendar?: boolean }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={styles.row}>
      <Skeleton className="h-3 w-4/5 rounded" />
      {calendar ? (
        <Skeleton className="h-6 w-2/5 rounded" style={{ marginLeft: `${(i * 17) % 60}%` }} />
      ) : (
        <>
          <Skeleton className="h-3 w-2/3 rounded" />
          <Skeleton className="h-5 w-full rounded" />
        </>
      )}
    </div>
  ));
}

function Panel({ rows, chart, calendar }: { rows: number; chart?: boolean; calendar?: boolean }) {
  return (
    <div className={`${page.tile} ${styles.panel}`} data-calendar={calendar || undefined}>
      <div className={styles.line}>
        <Skeleton className="h-4 w-2/5 rounded" />
        <Skeleton className="h-8 w-1/5 rounded-lg" />
      </div>
      {chart ? (
        <>
          <Skeleton className="h-8 w-3/5 rounded-full" />
          <Skeleton className="h-6 w-1/3 rounded" />
          <Skeleton className="min-h-32 flex-1 rounded-lg" />
          <Skeleton className="h-3 w-2/3 rounded" />
        </>
      ) : (
        <>
          <Skeleton className="h-8 w-full rounded-lg" />
          <div><Rows count={rows} calendar={calendar} /></div>
        </>
      )}
    </div>
  );
}

export function ActivitySkeleton() {
  return (
    <div className={styles.body} role="status">
      <span className="sr-only">Loading activity</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="mb-6 flex gap-3">
          <Skeleton className="size-2 rounded-full" />
          <div className="flex-1">
            <Skeleton className="mb-2 h-3 w-32 rounded" />
            <Skeleton className="h-4 w-2/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function StaffLoading() {
  const { path, params } = useStaffRoute();
  const permissions = useStaffPermissions();
  if (path === '/reports') return <ReportsSkeleton />;
  if (path === '/settings') {
    return (
      <section className={page.page}>
        <h1 className={page.title}>Resort settings</h1>
        <SettingsSkeleton />
      </section>
    );
  }

  const calendar = path === '/calendar' || (path === '/reservations' &&
    (params.get('view') === 'calendar' || !permissions.includes('reservations.view')));
  const reservations = calendar || path === '/reservations';
  const dashboard = path === '/';
  const title = path === '/activities' ? 'Activities' : path === '/guests' ? 'Guests' : dashboard ? 'Dashboard' : reservations ? 'Reservations' : path === '/team' ? 'Team' : 'Spaces';

  return (
    <section className={page.page} role="status">
      <span className="sr-only">Loading {calendar ? 'calendar' : title}</span>
      <div className={styles.line} aria-hidden="true">
        <h1 className={page.title}>{title}</h1>
        <Skeleton className="h-8 w-1/4 max-w-40 rounded-full" />
      </div>
      <div aria-hidden="true" className={`${page.grid} ${styles.body}`}>
        {path === '/activities' ? <div className="self-start"><Panel rows={2} /></div> : path === '/guests' ? <Panel rows={8} /> : reservations ? (
          <>
            <Skeleton className="h-10 w-48 max-w-full rounded-t-lg" />
            <Panel rows={calendar ? 12 : 8} calendar={calendar} />
          </>
        ) : (
          <>
            <StaffMetrics label="Summary" className={styles.summary}>
              {[0, 1, 2, 3].map((key) => (
                <div className={metrics.metric} key={key}>
                  <Skeleton className="h-4 w-3/5 rounded" />
                  <Skeleton className="my-1 h-6 w-1/4 rounded" />
                  <Skeleton className="h-3 w-2/5 rounded" />
                </div>
              ))}
            </StaffMetrics>
            <div className={styles.columns} data-dashboard={dashboard || undefined}>
              <Panel rows={dashboard ? 4 : 5} />
              <Panel rows={path === '/team' ? 3 : 7} chart={dashboard} />
              {dashboard && <><Panel rows={3} /><Panel rows={3} /></>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
