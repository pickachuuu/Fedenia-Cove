'use client';

import { useMobile } from './use-mobile';
import { EmptyState } from '../../components/empty-state';
import { ProgressBar } from '@heroui/react/progress-bar';
import { Tabs } from '@heroui/react/tabs';
import tabs from './staff-view-tabs.module.css';
import { Children, type ReactNode, useMemo, useState } from 'react';
import { ReservationOperation } from '../../features/reservations/reservation-operation';
import { canPerformReservationAction } from '../../features/reservations/reservation-permissions';
import { ReservationActionButton } from './reservations/reservation-action-button';
import { StaffIcon } from './staff-icon';
import { StaffLink as Link } from './staff-route';
import { useStore } from 'zustand';
import {
  accommodationSummary, depositSummary, formatArrivalTime, formatDate, formatMoney,
  formatStayEvent, nextStayAction, type StayAction, isClosedBooking,
} from '../../features/reservations/preview-data';
import { NewReservationButton, useReservationPreview } from '../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { shortDate, weekAvailability } from './accommodations/availability-week';
import { OccupancyChart } from './occupancy-chart';
import { isOverdue } from '../../features/reservations/register-data';
import { BookingStatusChip } from './reservations/booking-status-chip';
import styles from './dashboard-layout.module.css';
import page from './staff-page.module.css';
import { Metric, StaffMetrics } from './staff-metrics';
import { StaffTableFooter } from './staff-table-footer';
import { StaffTile } from './staff-tile';

const detailsUrl = (reference: string) => `/reservations?reference=${encodeURIComponent(reference)}`;

function AttentionRow({ href, icon, title, detail, count }: {
  href: string;
  icon: 'clock' | 'deposits' | 'maintenance';
  title: string;
  detail: string;
  count?: number;
}) {
  return (
    <li>
      <Link className={styles.entry} href={href} data-icon={icon}>
        <StaffIcon name={icon} />
        <span><strong>{title}</strong><small>{detail}</small></span>
        {count != null && <strong className={styles.count}>{count}</strong>}
        <StaffIcon name="next" />
      </Link>
    </li>
  );
}

function DashboardList({ label, children }: { label: string; children: ReactNode }) {
  const [page, setPage] = useState(1);
  const rows = Children.toArray(children);
  const size = 3;
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
  const start = (current - 1) * size;

  return (
    <>
      <ul className={styles.list}>{rows.slice(start, start + size)}</ul>
      {rows.length > size && (
        <StaffTableFooter ariaLabel={`Browse ${label}s`} label={label} total={rows.length}
          page={current} pageSize={size} onPageChange={setPage} />
      )}
    </>
  );
}

export function DashboardLayout() {
  const mobile = useMobile();
  const [range, setRange] = useState(7);
  const [operation, setOperation] = useState<{ reference: string; action: StayAction }>();
  const permissions = useStaffPermissions();
  const { enabled, workspace, showSaveNotice } = useReservationPreview();
  const { rooms, reservations, startDate: today } = useStore(workspace);
  const canViewReservations = permissions.includes('reservations.view');
  const canViewCalendar = permissions.includes('calendar.view');
  const canViewRooms = permissions.includes('accommodations.view');
  const showBookings = canViewReservations || canViewCalendar;
  const bookings = canViewReservations ? reservations.filter((item) => !isClosedBooking(item.status)) : [];
  const arrivals = bookings.filter((item) => item.arrival === today);
  const departures = bookings.filter((item) => item.departure === today);
  const current = bookings.find((item) => item.reference === operation?.reference);
  const overdue = bookings.filter((item) => isOverdue(item, today));
  const holds = bookings.filter((item) => item.status === 'pending' && item.holdUntil)
    .sort((a, b) => Date.parse(a.holdUntil!) - Date.parse(b.holdUntil!));
  const closedRooms = canViewRooms ? rooms.reduce((total, room) => total + (room.blocks ?? [])
    .filter((block) => block.arrival <= today && today < block.departure)
    .reduce((sum, block) => sum + block.units, 0), 0) : 0;
  const deposits = bookings.map((booking) => ({ booking, due: depositSummary(booking).due ?? 0 }))
    .filter(({ due }) => due > 0)
    .sort((a, b) => a.booking.arrival.localeCompare(b.booking.arrival));
  const reviewCount = new Set([...overdue, ...holds, ...deposits.map(({ booking }) => booking)]
    .map(({ reference }) => reference)).size;
  const missedArrivals = overdue.filter((booking) => !booking.checkedInAt).length;
  const missedDepartures = overdue.length - missedArrivals;
  const dueTotal = deposits.reduce((sum, item) => sum + item.due, 0);
  const received = bookings.reduce((sum, item) => sum + depositSummary(item).received, 0);
  const week = useMemo(() => canViewCalendar && enabled ? weekAvailability(today, rooms, reservations, range) : null,
    [canViewCalendar, enabled, today, rooms, reservations, range]);
  const arrivalDate = (date: string) => date === today ? 'Today' : shortDate.format(new Date(date));

  return (
    <section className={page.page} aria-labelledby="dashboard-heading">
      <div className={styles.header}>
        <h1 id="dashboard-heading" className={page.title}>Dashboard</h1>
        <div className={styles.tools}><span>{enabled && showBookings && 'Sample bookings · '}<time dateTime={today}>{formatDate(today)}</time></span><NewReservationButton /></div>
      </div>
      <div className={`${page.grid} ${styles.board}`}>
        {showBookings && enabled && (
          <StaffMetrics label="Daily summary">
            {canViewReservations && (
              <>
                <Metric href="/reservations?filter=arrival" label="Arrivals today" icon="arrival" value={arrivals.length}
                  detail={`${arrivals.filter((item) => item.checkedInAt).length} checked in`} />
                <Metric href="/reservations?filter=departure" label="Departures today" icon="departure" value={departures.length}
                  detail={`${departures.filter((item) => item.checkedOutAt).length} checked out`} />
              </>
            )}
            {week && (
              <Metric href={canViewRooms ? '/accommodations?available=today' : '/reservations?view=calendar'} label="Available tonight" icon="rooms" value={week.days[0].available}
                detail={mobile && !week.total ? 'No overnight rooms' : `Of ${week.total} rooms`} />
            )}
            {canViewReservations && (
              <Metric href="/reservations?filter=deposits" label="Deposits due" icon="deposits" value={deposits.length} detail={formatMoney(dueTotal)} />
            )}
          </StaffMetrics>
        )}
        {showBookings && !enabled && <p>Live reservation data is unavailable.</p>}
        {canViewReservations && enabled && (
          <StaffTile label="Today’s operations" className={styles.arrivals} action={reservations.length ? { href: '/reservations', label: 'View register' } : undefined}>
            {!reservations.length ? (
              <EmptyState scene="desk" title="No reservations yet"
                description="Today’s arrivals and departures will appear here.">
                <Link className={styles.action} href="/reservations">View reservations</Link>
              </EmptyState>
            ) : (
              <Tabs variant="secondary" defaultSelectedKey="arrivals">
                <Tabs.List aria-label="Today’s stays" className={tabs.list}>
                  <Tabs.Tab id="arrivals" className={tabs.tab}>
                    <span>Arrivals</span><span className={tabs.count}>{arrivals.length}</span>
                  </Tabs.Tab>
                  <Tabs.Tab id="departures" className={tabs.tab}>
                    <span>Departures</span><span className={tabs.count}>{departures.length}</span>
                  </Tabs.Tab>
                </Tabs.List>
                {[arrivals, departures].map((group, index) => {
                  const inbound = index === 0;
                  const id = inbound ? 'arrivals' : 'departures';
                  const action = inbound ? 'check-in' : 'check-out';
                  const ordered = group.slice().sort((a, b) => {
                    const done = inbound ? 'checkedInAt' : 'checkedOutAt';
                    return Number(!!a[done]) - Number(!!b[done]) ||
                      (inbound ? (a.expectedArrivalMinutes ?? 1440) - (b.expectedArrivalMinutes ?? 1440) : 0);
                  });
                  return (
                    <Tabs.Panel id={id} key={id}>
                      <DashboardList label={inbound ? 'arrival' : 'departure'}>
                        {ordered.map((booking) => {
                          const { reference, guest, expectedArrivalMinutes } = booking;
                          const done = inbound ? booking.checkedInAt : booking.checkedOutAt;
                          return (
                            <li key={reference} className={styles.stay}>
                              <Link className={styles.entry} href={detailsUrl(reference)}>
                                <span className={styles.guest}>
                                  <strong>{guest.name}</strong>
                                  <small>{inbound && expectedArrivalMinutes != null && formatArrivalTime(expectedArrivalMinutes) + ' · '}
                                    {accommodationSummary(booking)}</small>
                                </span>
                                {done ? <small>{inbound ? 'Checked in' : 'Checked out'}</small> : <BookingStatusChip status={booking.status} />}
                              </Link>
                              {nextStayAction(booking, today) === action && canPerformReservationAction(permissions, action)
                                ? <ReservationActionButton action={action} guestName={guest.name} onPress={() => setOperation({ reference, action })} />
                                : <Link className={styles.action} href={detailsUrl(reference)} aria-label={`Details for ${guest.name}`}>Details</Link>}
                            </li>
                          );
                        })}
                      </DashboardList>
                      {!group.length && <p>No {id} today.</p>}
                    </Tabs.Panel>
                  );
                })}
              </Tabs>
            )}
          </StaffTile>
        )}
        {week && (mobile && !week.total ? (
          <StaffTile label="Occupancy forecast" className={styles.availability}>
            <EmptyState scene="rooms" title="No overnight rooms yet"
              description="The forecast will appear when overnight rooms are available.">
              {canViewRooms && <Link className={styles.action} href="/accommodations">View spaces</Link>}
            </EmptyState>
          </StaffTile>
        ) : <OccupancyChart days={week.days} onRangeChange={setRange} />)}
        {canViewReservations && enabled && (
          <StaffTile label="Deposit collection" className={styles.deposits}>
            {received + dueTotal > 0 ? (
              <ProgressBar aria-label="Deposits collected" value={received} maxValue={received + dueTotal}>
                <div className={styles.header}>
                  <strong>{formatMoney(received)} collected</strong>
                  <ProgressBar.Output />
                </div>
                <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
              </ProgressBar>
            ) : null}
            <DashboardList label="deposit">
              {deposits.map(({ booking, due }) => (
                <li key={booking.reference}>
                  <Link className={styles.entry} href={detailsUrl(booking.reference)}>
                    <span><strong>{booking.guest.name}</strong><small>Check-in · {arrivalDate(booking.arrival)}</small></span>
                    <strong className={styles.amount}>{formatMoney(due)}</strong>
                  </Link>
                </li>
              ))}
            </DashboardList>
            {!deposits.length && <p>No outstanding deposits.</p>}
          </StaffTile>
        )}
        {enabled && canViewReservations && (
          <StaffTile label="Needs attention" className={styles.attention}>
            <div className={styles.review}>
              <strong>{reviewCount === 1 ? '1 reservation' : `${reviewCount} reservations`} to review</strong>
              <time dateTime={today}>{formatDate(today)}</time>
            </div>
            <DashboardList label="alert">
              {overdue.length > 0 && (
                <AttentionRow href="/reservations?filter=overdue" icon="clock" title="Overdue stays"
                  detail={`${missedArrivals} arrival${missedArrivals === 1 ? '' : 's'} · ${missedDepartures} departure${missedDepartures === 1 ? '' : 's'}`}
                  count={overdue.length} />
              )}
              {holds.map(({ reference, guest, holdUntil }) => (
                <AttentionRow key={reference} href={detailsUrl(reference)} icon="clock"
                  title={guest.name} detail={`Hold expires ${formatStayEvent(holdUntil!)}`} />
              ))}
              {deposits.length > 0 && (
                <AttentionRow href="/reservations?filter=deposits" icon="deposits" title="Pending deposits"
                  detail={`${formatMoney(dueTotal)} outstanding`} count={deposits.length} />
              )}
              {closedRooms > 0 && (
                <AttentionRow href="/accommodations#maintenance" icon="maintenance" title="Room closures"
                  detail="Maintenance or out of service today" count={closedRooms} />
              )}
            </DashboardList>
            {!overdue.length && !holds.length && !deposits.length && !closedRooms && <p className={styles.caughtUp}><StaffIcon name="service" />You’re all caught up.</p>}
          </StaffTile>
        )}
        {!showBookings && <p>No booking widgets available for your role.</p>}
      </div>
      {operation && current && (
        <ReservationOperation action={operation.action} reservation={current} reservations={reservations}
          propertyDate={today} onClose={() => setOperation(undefined)}
          commit={async (change, notice) => {
            const error = await change();
            if (error) return error;
            setOperation(undefined);
            showSaveNotice(notice);
          }} />
      )}
    </section>
  );
}
