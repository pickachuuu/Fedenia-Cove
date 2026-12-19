import { StayDateRange } from '@fedenia/shared/stay-date-range';
import { parseDate } from '@internationalized/date';
import type { Search } from '../lib/booking-preview';

const dateLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

function CoveWindow() {
  return <svg className="cove-window" viewBox="0 0 60 72" fill="none" aria-hidden="true">
    <defs>
      <clipPath id="cove-window-arch"><path d="M1 71V30a29 29 0 0 1 58 0v41Z" /></clipPath>
    </defs>
    <g clipPath="url(#cove-window-arch)">
      <path fill="#1256a0" d="M0 0h60v72H0z" />
      <circle cx="22" cy="26" r="8" fill="#ffda91" />
      <path d="M60 21 47 28 42 38 30 43H60Z" fill="#79add9" />
      <path d="M0 31 10 37 17 44H0Z" fill="#a7cce9" />
      <path d="M0 43h60v29H0z" fill="#307abb" />
      <g stroke="white" strokeLinecap="round" strokeWidth="1.5">
        <path d="M0 43h60M14 48h14m-10 4h6M0 60q7-5 15 0t15 0 15 0 15 0M0 66q7-5 15 0t15 0 15 0 15 0" />
        <path d="M35 15q3-1 5 2 1-4 5-4M33 21q2-1 4 1 1-2 3-2" />
      </g>
    </g>
  </svg>;
}

function StayDate({ label, date }: { label: string; date: string }) {
  return <span className="stay-date">
    <span className="stay-caption">{label}
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
    <span className="stay-value">{date}</span>
  </span>;
}

export default function StaySearch({ search, today, onChange }: {
  search: Search; today: string; onChange(next: Search): void;
}) {
  const range = search.arrival && search.departure
    ? { start: parseDate(search.arrival), end: parseDate(search.departure) } : null;
  const arrival = range ? dateLabel.format(new Date(search.arrival)) : 'Add date';
  const departure = range ? dateLabel.format(new Date(search.departure)) : 'Add date';
  const nights = range ? range.end.compare(range.start) : 0;
  const guests = Number(search.guests);
  const setGuests = (value: string) => onChange({ ...search, guests: value });

  return <form className="stay-search" aria-label="Plan your stay" onSubmit={event => event.preventDefault()}>
    <CoveWindow />
    <StayDateRange minimumDate={parseDate(today)} isDisabled={false} value={range}
      trigger={{
        label: 'Choose stay dates, check-in ' + arrival + ', check-out ' + departure,
        content: <>
          <StayDate label="Check-in" date={arrival} />
          <span className="stay-length">{nights > 0 ? nights + (nights === 1 ? ' night' : ' nights') : '–'}</span>
          <StayDate label="Check-out" date={departure} />
        </>,
      }}
      onChange={next => onChange({ ...search, arrival: next?.start.toString() ?? '', departure: next?.end.toString() ?? '' })}
    />
    <div className="party-size">
      <label className="stay-caption" htmlFor="guest-count">Guests</label>
      <div className="party-controls">
        <button type="button" aria-label="Remove guest" disabled={guests <= 1}
          onClick={() => setGuests(String(Math.max(1, guests - 1)))}>−</button>
        <input id="guest-count" type="number" inputMode="numeric" required min="1" value={search.guests}
          onChange={event => setGuests(event.target.value)} />
        <button type="button" aria-label="Add guest" onClick={() => setGuests(String(guests + 1))}>+</button>
      </div>
    </div>
  </form>;
}
