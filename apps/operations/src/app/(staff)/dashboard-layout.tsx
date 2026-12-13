'use client';

import { ProgressBar } from '@heroui/react/progress-bar';
import Link from 'next/link';
import { useStore } from 'zustand';
import {
  accommodationSummary, addDays, depositSummary, formatArrivalTime, formatDate, formatMoney,
  getUpcomingArrivals, isClosedBooking,
} from '../../features/reservations/preview-data';
import { useReservationPreview } from '../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { shortDate, weekAvailability } from './accommodations/availability-week';
import { OccupancyChart } from './occupancy-chart';
import { BookingStatusChip } from './reservations/booking-status-chip';
import styles from './dashboard-layout.module.css';
import page from './staff-page.module.css';
import { Metric, StaffMetrics } from './staff-metrics';
import { StaffTile } from './staff-tile';

type StaffAccess = { active: number; inactive: number; pending: number };

export function DashboardLayout({ access }: { access: StaffAccess | null }) {
  const permissions = useStaffPermissions();
  const { enabled, workspace } = useReservationPreview();
  const { rooms, reservations, startDate: today } = useStore(workspace);
  const canViewReservations = permissions.includes('reservations.view');
  const canViewCalendar = permissions.includes('calendar.view');
  const canViewTeam = permissions.includes('team.view');
  const showBookings = canViewReservations || canViewCalendar;
  const bookings = canViewReservations ? reservations.filter((item) => !isClosedBooking(item.status)) : [];
  const arrivals = bookings.filter((item) => item.arrival === today);
  const departures = bookings.filter((item) => item.departure === today);
  const upcoming = getUpcomingArrivals(today, bookings.filter((item) => !item.checkedInAt && !item.checkedOutAt))
    .flatMap(([, guests]) => guests);
  const deposits = bookings.map((booking) => ({ booking, due: depositSummary(booking).due ?? 0 }))
    .filter(({ due }) => due > 0)
    .sort((a, b) => a.booking.arrival.localeCompare(b.booking.arrival));
  const dueTotal = deposits.reduce((sum, item) => sum + item.due, 0);
  const received = bookings.reduce((sum, item) => sum + depositSummary(item).received, 0);
  const week = canViewCalendar && enabled ? weekAvailability(today, rooms, reservations) : null;
  const arrivalDate = (date: string) => date === today ? 'Today' : shortDate.format(new Date(date));

  return (
    <section className={page.page} aria-labelledby="dashboard-heading">
      <div className={styles.header}>
        <h1 id="dashboard-heading" className={page.title}>Dashboard</h1>
        <span>{enabled && showBookings && 'Sample bookings · '}<time dateTime={today}>{formatDate(today)}</time></span>
      </div>
      <div className={`${page.grid} ${styles.board}`}>
        {showBookings && enabled && (
          <StaffMetrics label="Daily summary">
            {canViewReservations && (
              <>
                <Metric label="Arrivals today" icon="arrival" value={arrivals.length}
                  detail={`${arrivals.filter((item) => item.checkedInAt).length} checked in`} />
                <Metric label="Departures today" icon="departure" value={departures.length}
                  detail={`${departures.filter((item) => item.checkedOutAt).length} checked out`} />
              </>
            )}
            {week && (
              <Metric label="Available tonight" icon="rooms" value={week.days[0].available}
                detail={`Of ${week.total} rooms`} />
            )}
            {canViewReservations && (
              <Metric label="Deposits due" icon="deposits" value={deposits.length} detail={formatMoney(dueTotal)} />
            )}
          </StaffMetrics>
        )}
        {showBookings && !enabled && <p>Live reservation data is unavailable.</p>}
        {canViewReservations && enabled && (
          <StaffTile label="Upcoming arrivals" className={styles.arrivals} action={{ href: '/reservations', label: 'View register' }}>
            <ul className={styles.list}>
              {upcoming.map((booking) => (
                <li key={booking.reference}>
                  <Link className={styles.entry} href={`/reservations?reference=${encodeURIComponent(booking.reference)}`}>
                    <time dateTime={booking.arrival}>
                      {arrivalDate(booking.arrival)}
                      {booking.expectedArrivalMinutes != null && <small>{formatArrivalTime(booking.expectedArrivalMinutes)}</small>}
                    </time>
                    <span className={styles.guest}>
                      <strong>{booking.guest.name}</strong>
                      <small>{accommodationSummary(booking)}</small>
                    </span>
                    <BookingStatusChip status={booking.status} />
                  </Link>
                </li>
              ))}
            </ul>
            {!upcoming.length && <p>No upcoming arrivals through {formatDate(addDays(today, 7))}.</p>}
          </StaffTile>
        )}
        {week && <OccupancyChart days={week.days} />}
        {canViewReservations && enabled && (
          <StaffTile label="Deposit collection" className={styles.deposits}>
            {received + dueTotal > 0 && (
              <ProgressBar aria-label="Deposits collected" value={received} maxValue={received + dueTotal}>
                <div className={styles.header}>
                  <strong>{formatMoney(received)} collected</strong>
                  <ProgressBar.Output />
                </div>
                <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
              </ProgressBar>
            )}
            <ul className={styles.list}>
              {deposits.map(({ booking, due }) => (
                <li key={booking.reference}>
                  <Link className={styles.entry} href={`/reservations?reference=${encodeURIComponent(booking.reference)}`}>
                    <span><strong>{booking.guest.name}</strong><small>Check-in · {arrivalDate(booking.arrival)}</small></span>
                    <strong className={styles.amount}>{formatMoney(due)}</strong>
                  </Link>
                </li>
              ))}
            </ul>
            {!deposits.length && <p>No outstanding deposits.</p>}
          </StaffTile>
        )}
        {canViewTeam && (
          <StaffTile label="Staff access" className={styles.team} action={{ href: '/team', label: 'View team' }}>
            {access ? (
              <dl>
                <div><dt>Active staff</dt><dd>{access.active}</dd></div>
                <div><dt>Inactive staff</dt><dd>{access.inactive}</dd></div>
                <div><dt>Pending invitations</dt><dd>{access.pending}</dd></div>
              </dl>
            ) : <p>Staff counts are temporarily unavailable.</p>}
          </StaffTile>
        )}
        {!showBookings && !canViewTeam && <p>Your role has no dashboard widgets. Contact a resort admin for access.</p>}
      </div>
    </section>
  );
}
