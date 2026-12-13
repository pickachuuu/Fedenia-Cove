import { useId, useState } from 'react';
import { formatDate } from '../../features/reservations/preview-data';
import type { weekAvailability } from './accommodations/availability-week';
import styles from './dashboard-layout.module.css';
import { sparklinePaths } from './sparkline-geometry';
import { StaffTile } from './staff-tile';

const weekday = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });

export function OccupancyChart({ days }: { days: ReturnType<typeof weekAvailability>['days'] }) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number>();
  const nights = days.map(({ arrival, available, booked }) => {
    const capacity = available + booked;
    const percent = capacity ? Math.round(100 * booked / capacity) : null;
    return { arrival, capacity, booked, percent };
  });
  const bookedNights = nights.reduce((sum, night) => sum + night.booked, 0);
  const capacity = nights.reduce((sum, night) => sum + night.capacity, 0);

  const active = hovered ?? selected;
  const night = nights[active];
  const { linePath, areaPath } = sparklinePaths(nights.map((item) => item.percent));

  return (
    <StaffTile label="7-night occupancy" className={styles.availability}
      action={{ href: '/reservations?view=calendar', label: 'Calendar' }}>
      <div className={styles.forecast}>
        <strong>{capacity ? Math.round(100 * bookedNights / capacity) + '%' : '—'}</strong>
        <span>{bookedNights} of {capacity} room nights booked or held</span>
      </div>
      <fieldset className={styles.chart} onPointerLeave={() => setHovered(undefined)}>
        <legend className="sr-only">Select a night for room counts</legend>
        <svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="var(--accent)" stopOpacity="0.32" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${id})`} />
          <path d={linePath} className={styles.trend} vectorEffect="non-scaling-stroke" pathLength="1" />
        </svg>
        {nights.map(({ arrival, percent, booked, capacity }, index) => (
          <label key={arrival} data-active={active === index || undefined}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setHovered(index);
            }}>
            <input type="radio" name={id} checked={selected === index}
              aria-label={`${formatDate(arrival)}, ${booked} of ${capacity} rooms booked or held`}
              onChange={() => setSelected(index)} onFocus={() => setHovered(undefined)} />
            <span className={styles.plot}>
              {percent != null && <span className={styles.dot} style={{ bottom: `${percent}%` }} />}
            </span>
            <strong>{percent == null ? '—' : `${percent}%`}</strong>
            <time dateTime={arrival}>{index === 0 ? 'Today' : weekday.format(new Date(arrival))}</time>
          </label>
        ))}
      </fieldset>
      <small>{formatDate(night.arrival)} · {night.booked} of {night.capacity} rooms booked or held</small>
    </StaffTile>
  );
}
