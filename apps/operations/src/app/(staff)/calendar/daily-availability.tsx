import { Button } from '@heroui/react/button';
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  bookingLabels, compactAccommodationName, formatArrivalTime, formatDate, formatStayEvent,
  type AccommodationType, type Reservation,
} from '../../../features/reservations/preview-data';
import { dailyAvailability, type CalendarBookingFilter } from './availability-data';
import styles from './calendar-layout.module.css';
import board from '../reservations/reservations-layout.module.css';

const hours = Array.from({ length: 24 }, (_, hour) => hour);
const manilaClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
function currentMinute() {
  const [hour, minute] = manilaClock.format(new Date()).split(':').map(Number);
  return hour * 60 + minute;
}

function position(start: number, end: number, lane: number) {
  const from = Math.max(0, start);
  const percent = (minutes: number) => (minutes / 1440) * 100 + '%';
  return {
    gridArea: `1 / ${lane + 1} / 2 / ${lane + 2}`,
    top: percent(from),
    height: percent(Math.min(1440, end) - from),
  };
}

type DayBooking = ReturnType<typeof dailyAvailability>[number]['bookings'][number];
type Selection = {
  selectedReference: string | null;
  onSelect?(reference: string, moveFocus: boolean): void;
};

function DayBar({ booking, name, selectedReference, onSelect }: Selection & { booking: DayBooking; name: string }) {
  const { start, end, lane, reservation, count } = booking;
  const { reference, guest, status, checkedInAt, checkedOutAt } = reservation;
  const selected = selectedReference === reference;
  const time = booking.allDay ? 'All day'
    : start < 0 ? 'Out ' + formatArrivalTime(end)
    : end > 1440 ? 'In ' + formatArrivalTime(start)
    : formatArrivalTime(start) + ' – ' + formatArrivalTime(end);
  const label = [
    onSelect ? guest.name : 'Reserved', name, bookingLabels[status], time,
    count + (count === 1 ? ' unit' : ' units'),
    checkedInAt && 'Checked in ' + formatStayEvent(checkedInAt),
    checkedOutAt && 'Checked out ' + formatStayEvent(checkedOutAt),
  ].filter(Boolean).join(' · ');
  const props = {
    className: styles.booking + ' ' + (booking.allDay ? styles.allDayBar : styles.dayBar),
    style: booking.allDay ? undefined : position(start, end, lane),
    'data-status': status, title: label, 'aria-label': label,
  };
  const text = <span className={styles.dayText}>
    <strong className={board.guestLabel}>{onSelect ? guest.name : 'Reserved'}{count > 1 && ' ×' + count}</strong>
    {!booking.allDay && <span>{time}</span>}
  </span>;
  if (!onSelect) return <span {...props} role="img">{text}</span>;
  return <Button {...props} variant="ghost" size="sm" data-booking-reference={reference}
    aria-expanded={selected} aria-controls={selected ? 'reservation-details' : undefined}
    onPress={({ pointerType }) => onSelect(reference, pointerType === 'keyboard' || pointerType === 'virtual')}>
    {text}
  </Button>;
}

export function DailyAvailability({ heading, date, today, rooms, reservations, filter, ...selection }: Selection & {
  heading(type: AccommodationType): React.ReactNode;
  date: string;
  today: boolean;
  rooms: AccommodationType[];
  reservations: Reservation[];
  filter?: CalendarBookingFilter;
}) {
  const rows = useMemo(() => dailyAvailability(date, reservations, rooms, filter)
    .filter(row => !filter || row.bookings.length || row.allDay.length), [date, reservations, rooms, filter]);
  const hasRows = rows.length > 0;
  const columns = rows.reduce((sum, row) => sum + row.columns, 0);
  const [now, setNow] = useState(currentMinute);
  useEffect(() => {
    if (!today) return;
    setNow(currentMinute());
    const timer = window.setInterval(() => setNow(currentMinute()), 30_000);
    return () => window.clearInterval(timer);
  }, [today]);

  if (!hasRows) return <p className={styles.emptyWeek} role="status">No matching bookings on this day.</p>;

  return <div className={`${styles.scroll} ${styles.dayScroll}`} data-panel-reveal role="region"
    aria-label={`Hourly availability for ${formatDate(date)}, Manila time`} tabIndex={0}>
    <table className={styles.dayTable} aria-label="Hourly availability by accommodation"
      style={{ minWidth: `calc(var(--time-width) + ${columns} * var(--lane-width))` }}>
      <colgroup><col className={styles.timeColumn} /><col span={columns} /></colgroup>
      <thead><tr>
        <th scope="col">Manila time</th>
        {rows.map(({ type, columns }) => (
          <th key={type.id} scope="col" colSpan={columns}>
            {heading(type)}
          </th>
        ))}
      </tr></thead>
      <tbody>
      {rows.some(row => row.allDay.length || row.blocks.length) && (
        <tr className={styles.allDayRow}>
          <th scope="row">All day</th>
          {rows.map(({ type, allDay, blocks, columns }) => (
            <td key={type.id} colSpan={columns}>
              <div className={styles.allDayList}>
                {allDay.map(booking => <DayBar key={booking.reservation.reference} booking={booking}
                  name={compactAccommodationName(type.name)} {...selection} />)}
                {blocks.map(block => (
                  <div key={block.id} className={styles.dayBlock} title={block.label}>
                    <strong>{block.kind === 'payment' ? 'Payment hold' : block.kind === 'maintenance' ? 'Maintenance' : 'Out of service'} · {block.units} blocked</strong>
                    <span>{block.label}</span>
                  </div>
                ))}
              </div>
            </td>
          ))}
        </tr>
      )}
      <tr>
        <th scope="row" className={styles.timeAxis}>
          {hours.map(hour => <div key={hour}>{hour % 12 || 12} {hour < 12 ? 'AM' : 'PM'}</div>)}
        </th>
        {rows.map(({ type, bookings, occupied, timedBlocks, columns }) => (
          <td key={type.id} colSpan={columns}>
            <div className={styles.dayLanes} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {occupied >= type.capacity && <span className={styles.unavailable}>No units available</span>}
              {timedBlocks.map(b => <div key={b.id} title={b.label} aria-label={b.label}
                className={styles.dayBlock} style={position(b.start, b.end, b.lane)}>
                <strong>{b.kind === 'payment' ? 'Payment hold' : b.kind === 'maintenance' ? 'Maintenance' : 'Out of service'}</strong>
                <span>{b.label}</span>
              </div>)}
              {bookings.map(booking => <Fragment key={booking.reservation.reference}>
                {booking.end > 0 && <DayBar booking={booking} name={compactAccommodationName(type.name)} {...selection} />}
                {booking.ready > booking.end && booking.end < 1440 &&
                  <span className={styles.cleaning} style={position(booking.end, booking.ready, booking.lane)}
                    title={`Cleaning until ${formatArrivalTime(booking.ready % 1440)}${booking.ready >= 1440 ? ' tomorrow' : ''}`}>
                    <span>Cleaning</span>
                  </span>}
              </Fragment>)}
              {today && <span className={styles.now} style={{ top: (now / 1440) * 100 + '%' }} aria-hidden="true" />}
            </div>
          </td>
        ))}
      </tr></tbody>
    </table>
  </div>;
}
