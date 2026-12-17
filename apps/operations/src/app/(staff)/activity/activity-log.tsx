'use client';

import { LoadErrorState } from '../../../components/load-error-state';
import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Tabs } from '@heroui/react/tabs';
import { useInfiniteQuery } from '@tanstack/react-query';
import { StaffLink as Link } from '../staff-route';
import { useStaffRoute } from '../staff-route';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import { activityAccess } from '../../../../../../supabase/functions/_shared/activity';
import { useEffect, useMemo, useState } from 'react';
import { activityModules, activityPageSize, type ActivityRow } from '../../../../../../supabase/functions/_shared/activity';
import { useStore } from 'zustand';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { bookingSourceLabels } from '../../../features/reservations/preview-data';
import { bookingEvents, type BookingEvent } from './booking-events';
import { EmptyState } from '../../../components/empty-state';
import { ActivitySkeleton } from '../staff-loading';
import { moduleIcons } from '../module-icons';
import { StaffTableFilterSelect, StaffTableFilters } from '../staff-table-filters';
import page from '../staff-page.module.css';
import tabs from '../staff-view-tabs.module.css';
import { loadActivity } from './activity-api';
import styles from './activity.module.css';

const date = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full' });
const time = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', timeStyle: 'medium' });
const emptyFilters = { module: 'all', days: 'all', search: '' };

function LogIcon({ path, className }: { path: string; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

function Timeline({ rows, canViewBookings }: { rows: (ActivityRow | BookingEvent)[]; canViewBookings: boolean }) {
  const days = new Map<string, typeof rows>();
  for (const row of rows) {
    const day = date.format(new Date(row.at));
    const group = days.get(day);
    if (group) group.push(row);
    else days.set(day, [row]);
  }

  return Array.from(days, ([day, events]) => (
    <section key={day} className={styles.day}>
      <h3>{day}</h3>
      <ol>
        {events.map(row => {
          const booking = canViewBookings && (row.module === 'reservations' || row.module === 'payments');
          return (
            <li key={row.id} className={styles.event}>
              <LogIcon className={styles.marker} path={moduleIcons[row.module]} />
              <p className={styles.meta}>
                <time dateTime={row.at}>{time.format(new Date(row.at))}</time>
                <span>{'source' in row ? bookingSourceLabels[row.source] + ' · Demo' : activityModules[row.module]}</span>
              </p>
              <p>
                <strong>{row.action}</strong>
                {row.target && <> · {booking ? (
                  <Link className={styles.reference} href={'/reservations?reference=' + encodeURIComponent(row.target)}
                    aria-label={'Open reservation ' + row.target}>{row.target}</Link>
                ) : row.target}</>}
                {row.actor && <span className={styles.actor}> by {row.actor}</span>}
              </p>
              {row.details.length > 0 && (
                <ul className={styles.changes}>
                  {row.details.map((value, i) => <li key={i}>{value}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  ));
}

type LogProps = {
  preview: string | null;
  personal: boolean;
  scope: 'all' | 'global' | 'mine';
  canViewBookings: boolean;
  canViewGlobal: boolean;
};

export function ActivityScreen({ previewEnabled }: { previewEnabled: boolean }) {
  const permissions = useStaffPermissions();
  const { previewId: preview } = useReservationPreview();
  const { params } = useStaffRoute();
  const personal = !activityAccess(permissions).length;
  const canViewBookings = permissions.includes('reservations.view');
  const canViewGlobal = previewEnabled && canViewBookings && permissions.includes('activity.view_operations');
  const requested = params.get('scope');
  const scope = personal || requested === 'mine' ? 'mine' : requested === 'global' && canViewGlobal ? 'global' : 'all';
  const Log = scope === 'global' ? GlobalLog : StaffLog;
  return (
    <section className={page.page} aria-labelledby="activity-title">
      <h1 className={page.title} id="activity-title">{personal ? 'My activity' : 'Activity log'}</h1>
      <Log key={scope} preview={preview} personal={personal}
        scope={scope} canViewGlobal={canViewGlobal} canViewBookings={canViewBookings} />
    </section>
  );
}

function GlobalLog(props: LogProps) {
  const { workspace, pending, retryLoad, refreshBookings } = useReservationPreview();
  const reservations = useStore(workspace, state => state.reservations);
  const startDate = useStore(workspace, state => state.startDate);
  const events = useMemo(() => bookingEvents(reservations), [reservations]);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(activityPageSize);
  const [filters, setFilters] = useState({ search: '', source: 'all', days: 'all' });
  function update(next: Partial<typeof filters>) {
    setLimit(activityPageSize);
    setFilters(current => ({ ...current, ...next }));
  }
  async function refresh() {
    setRefreshing(true);
    try {
      setFailed(!await refreshBookings());
    } finally {
      setRefreshing(false);
    }
  }
  const since = filters.days === 'all' ? -Infinity :
    Date.parse(startDate + 'T00:00:00+08:00') - (Number(filters.days) - 1) * 86400000;
  const search = filters.search.trim().toLowerCase();
  const matches = events.filter(row => (filters.source === 'all' || filters.source === row.source)
    && Date.parse(row.at) >= since
    && [row.action, row.target, bookingSourceLabels[row.source]].join(' ').toLowerCase().includes(search));
  const loadFailed = failed || !!retryLoad;
  const filtered = filters.search || filters.source !== 'all' || filters.days !== 'all';
  return (
    <LogFrame {...props} isFetching={refreshing || (pending && !retryLoad)} refetch={refresh}>
      <div className={styles.feed} aria-busy={refreshing || (pending && !retryLoad)}>
        <StaffTableFilters searchLabel="Search booking events" placeholder="Search booking events" search={filters.search}
          onSearchChange={search => update({ search })}
          onClear={filtered ? () => update({ search: '', source: 'all', days: 'all' }) : undefined}>
          <StaffTableFilterSelect label="Source" options={bookingSourceLabels} value={filters.source}
            onChange={source => update({ source })} />
          <StaffTableFilterSelect label="Date range" options={{ 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' }}
            value={filters.days} onChange={days => update({ days })} />
        </StaffTableFilters>
        {loadFailed && matches.length > 0 && <p role="alert">Couldn’t refresh booking activity. Please try again.</p>}
        {loadFailed && !matches.length && (
          <div className={styles.empty}>
            <LoadErrorState title="Couldn’t load booking activity" onRetry={refresh} isRetrying={refreshing} />
          </div>
        )}
        {!loadFailed && (pending ? <ActivitySkeleton />
          : !matches.length && <p className={styles.empty} role="status">{filtered ? 'No booking events match your filters.' : 'No booking activity yet.'}</p>)}
        <Timeline rows={matches.slice(0, limit)} canViewBookings={props.canViewBookings} />
        {matches.length > limit && (
          <Button className={styles.older} variant="outline" onPress={() => setLimit(n => n + activityPageSize)}>
            Load older activity
          </Button>
        )}
      </div>
    </LogFrame>
  );
}

function StaffLog(props: LogProps) {
  const { preview, canViewBookings } = props;
  const mine = props.scope === 'mine';
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);

  useEffect(() => {
    if (search === filters.search) return;
    const timer = window.setTimeout(() => setFilters(current => ({ ...current, search })), 300);
    return () => window.clearTimeout(timer);
  }, [search, filters.search]);

  const { data, isPending, isFetching, isError, refetch, fetchNextPage, hasNextPage, isFetchNextPageError } =
    useInfiniteQuery({
      queryKey: ['activity', preview, mine, filters],
      retry: false,
      staleTime: 30_000,
      gcTime: 60_000,
      initialPageParam: 1,
      queryFn: async ({ pageParam }) => {
        const result = await loadActivity({
          ...filters, days: filters.days === 'all' ? undefined : Number(filters.days), mine, page: pageParam,
        }, preview);
        if (!result) throw new Error('Could not load activity');
        return result;
      },
      getNextPageParam: (last, pages) =>
        last.rows.length && pages.length * activityPageSize < last.total ? pages.length + 1 : undefined,
    });

  // New events can move the page boundary while someone reads older activity.
  const rows = Array.from(new Map(data?.pages.flatMap(p => p.rows.map(row => [row.id, row] as const))).values());
  const filtered = !!search || filters.module !== 'all' || filters.days !== 'all';
  const panel = (
    <div className={styles.feed} aria-busy={isFetching}>
      <StaffTableFilters searchLabel="Search activity" placeholder="Search activity" search={search}
        onSearchChange={setSearch} onClear={filtered ? () => { setSearch(''); setFilters(emptyFilters); } : undefined}>
        <StaffTableFilterSelect label="Module" options={activityModules} value={filters.module}
          onChange={module => setFilters(current => ({ ...current, module }))} />
        <StaffTableFilterSelect label="Date range" options={{ 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' }}
          value={filters.days} onChange={days => setFilters(current => ({ ...current, days }))} />
      </StaffTableFilters>
      {isPending && <ActivitySkeleton />}
      {isError && !rows.length && (
        <div className={styles.empty}>
          <LoadErrorState title="Couldn’t load activity" onRetry={() => void refetch()} isRetrying={isFetching} />
        </div>
      )}
      {data && !isError && !rows.length && (
        <div className={styles.empty}>
          {filtered || filters.search ? (
            <p role="status">No activity matches your filters.</p>
          ) : (
            <EmptyState scene="desk" title="No activity yet" description="Recorded actions will appear here with the employee and time." />
          )}
        </div>
      )}
      <Timeline rows={rows} canViewBookings={canViewBookings} />
      {isError && rows.length > 0 && <p role="alert">{isFetchNextPageError ? 'Couldn’t load older activity. Please try again.'
        : 'Couldn’t load activity. Refresh to try again.'}</p>}
      {hasNextPage && (
        <Button className={styles.older} variant="outline" isDisabled={isFetching}
          onPress={() => void fetchNextPage()}>Load older activity</Button>
      )}
    </div>
  );

  return <LogFrame {...props} isFetching={isFetching} refetch={refetch}>{panel}</LogFrame>;
}

function LogFrame({ preview, personal, scope, canViewGlobal, isFetching, refetch, children }: LogProps & {
  isFetching: boolean; refetch(): void; children: React.ReactNode;
}) {
  const { update } = useStaffRoute();
  return (
    <Card className={`${page.tile} ${styles.history}`}>
      <Card.Header className={styles.header}>
        <h2>{scope === 'global' ? 'Resort bookings' : 'Event history'}</h2>
        <span>{preview && 'Temporary workspace · '}Manila time</span>
        <Button size="sm" variant="outline" isDisabled={isFetching} onPress={() => void refetch()}>
          <LogIcon path="M20 10a8 8 0 1 0-1 6M20 4v6h-6" />
          Refresh
        </Button>
      </Card.Header>
      {personal ? children : (
        <Tabs className={styles.tabs} variant="secondary" selectedKey={scope}
          onSelectionChange={key => update(new URLSearchParams(key === 'all' ? '' : 'scope=' + key), 'replace')}>
          <Tabs.ListContainer>
            <Tabs.List aria-label="Activity scope" className={`${tabs.list} ${styles.scopes}`}>
              <Tabs.Tab id="all" className={tabs.tab}>{canViewGlobal ? 'Staff activity' : 'All activity'}</Tabs.Tab>
              {canViewGlobal && <Tabs.Tab id="global" className={tabs.tab}>Global</Tabs.Tab>}
              <Tabs.Tab id="mine" className={tabs.tab}>My activity</Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel className={styles.panel} id={scope}>{children}</Tabs.Panel>
        </Tabs>
      )}
    </Card>
  );
}
