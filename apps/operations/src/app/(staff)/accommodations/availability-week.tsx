import { useMobile } from '../use-mobile';
import { Button } from '@heroui/react/button';
import { useState } from 'react';
import { addDays, overnightUnits, ratesFor, type AccommodationType, type Reservation } from '../../../features/reservations/preview-data';
import styles from './accommodations-layout.module.css';

export const shortDate = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });

export function weekAvailability(start: string, rooms: AccommodationType[], reservations: Reservation[], length = 7) {
  const overnightRooms = rooms.filter(room => ratesFor(room).some(rate => rate.kind === 'overnight'));
  const total = overnightRooms.reduce((sum, room) => sum + room.capacity, 0);
  const days = Array.from({ length }, (_, i) => {
    const arrival = addDays(start, i);
    const available = overnightRooms.reduce((sum, room) => sum + (overnightUnits(room, arrival, reservations) ?? 0), 0);
    const blocked = overnightRooms.reduce((sum, room) => sum + room.capacity - (overnightUnits(room, arrival, []) ?? 0), 0);
    return { arrival, available, blocked, booked: total - available - blocked };
  });
  return { total, days };
}

type Week = ReturnType<typeof weekAvailability>;
type Night = Week['days'][number];

function UnitStack({ night, total }: { night: Night; total: number }) {
  // Layer the fills so fractional heights never expose a seam between colors.
  return (
    <svg aria-hidden="true" viewBox={`0 0 1 ${total}`} preserveAspectRatio="none" className={styles.stack}>
      <rect width="1" height={total} className={styles.available} />
      <rect width="1" height={night.booked + night.blocked} className={styles.booked} />
      <rect width="1" height={night.blocked} className={styles.blocked} />
    </svg>
  );
}

export function AvailabilityWeek({ week: { days, total }, today }: { week: Week; today: string }) {
  const mobile = useMobile();
  const [selected, setSelected] = useState<number>();
  const [focused, setFocused] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const active = hovered ?? focused ?? selected ?? (mobile ? 0 : undefined);
  const night = days[active ?? 0];
  const dateLabel = (arrival: string) => shortDate.format(new Date(arrival));
  return (
    <>
      <div className={styles.readout}>
        <strong>{night.arrival === today ? 'Today, ' : ''}{dateLabel(night.arrival)}</strong>
        <span>{night.available} of {total} available</span>
      </div>
      <div role="group" aria-label="Overnight availability by date" className={styles.chart}
        onPointerLeave={() => setHovered(undefined)}>
        {days.map((day, index) => (
          <Button key={day.arrival} variant="ghost" className={styles.column} type="button"
            aria-label={`${dateLabel(day.arrival)}, ${day.available} available, ${day.booked} booked or held, ${day.blocked} blocked`}
            aria-pressed={(mobile ? active : selected) === index} data-active={active === index || undefined}
            onHoverStart={() => setHovered(index)} onHoverEnd={() => setHovered(undefined)}
            onFocus={event => { if (event.target.matches(':focus-visible')) setFocused(index); }} onBlur={() => setFocused(undefined)}
            onPress={() => setSelected(current => !mobile && current === index ? undefined : index)}>
            <UnitStack night={day} total={total} />
            <span>{weekday.format(new Date(day.arrival))}</span>
          </Button>
        ))}
      </div>
      {mobile ? (
        <dl className={styles.nightSummary} aria-live="polite" aria-label={`Overnight units for ${dateLabel(night.arrival)}`}>
          <div><dt>Available</dt><dd>{night.available}</dd></div>
          <div><dt>Booked or held</dt><dd>{night.booked}</dd></div>
          <div><dt>Blocked</dt><dd>{night.blocked}</dd></div>
        </dl>
      ) : (
        <table className={styles.breakdown}>
          <caption className="sr-only">Overnight units by date and booking status</caption>
          <thead><tr>
            <th scope="col">Date</th>
            <th scope="col"><i className={styles.available} />Available</th>
            <th scope="col"><i className={styles.booked} />Booked or held</th>
            <th scope="col"><i className={styles.blocked} />Blocked</th>
          </tr></thead>
          <tbody>{days.map((day, index) => (
            <tr key={day.arrival} data-active={active === index || undefined}
              onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(index); }}
              onPointerLeave={() => setHovered(undefined)}>
              <th scope="row">
                <span className={styles.dayName}>{weekday.format(new Date(day.arrival))}, </span>
                <time dateTime={day.arrival}>{dateLabel(day.arrival)}</time>
              </th>
              <td>{day.available}</td><td>{day.booked}</td><td>{day.blocked}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}
