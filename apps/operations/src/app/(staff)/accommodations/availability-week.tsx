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

export function AvailabilityWeek({ rooms, reservations, today, start = today }: {
  rooms: AccommodationType[];
  reservations: Reservation[];
  today: string;
  start?: string;
}) {
  const { total, days } = weekAvailability(start, rooms, reservations);
  if (!total && rooms.length) return <p className={styles.hint}>Only timed visits are offered. Choose a visit time in Reservations to check availability.</p>;
  return (
    <>
      <div className={styles.legend}><span>Available</span><span>Booked or held</span><span>Blocked</span></div>
      <ul className={styles.days}>
        {days.map(({ arrival, available, booked, blocked }) => (
          <li key={arrival} data-today={arrival === today || undefined}>
            <div className={styles.line}>
              <span>{arrival === today ? 'Today' : weekday.format(new Date(arrival))}, {shortDate.format(new Date(arrival))}</span>
              <strong>{available} of {total} available</strong>
            </div>
            <div aria-hidden="true" className={styles.bar}>
              <span style={{ flex: available }} /><span style={{ flex: booked }} /><span style={{ flex: blocked }} />
            </div>
            <small>{booked} booked or held · {blocked} blocked</small>
          </li>
        ))}
      </ul>
    </>
  );
}
