import { useId, useState } from 'react';
import { Calendar } from '@heroui/react/calendar';
import { DateField } from '@heroui/react/date-field';
import { DatePicker } from '@heroui/react/date-picker';
import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';
import { useRoomCalendar } from './useRoomCalendar';
import { StayDateRange } from '@fedenia/shared/stay-date-range';
import { time } from '../lib/room-details';
import { parseDate } from '@internationalized/date';
import type { BookingMode, Room, Search } from '../lib/booking-preview';

const dateLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

function CoveWindow() {
  const arch = useId();
  return <svg className="cove-window" viewBox="0 0 60 72" fill="none" aria-hidden="true">
    <defs>
      <clipPath id={arch}><path d="M1 71V30a29 29 0 0 1 58 0v41Z" /></clipPath>
    </defs>
    <g clipPath={`url(#${arch})`}>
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

function CalendarRoom({ room }: { room?: Room }) {
  const photo = room?.photos[0]?.thumbnail;
  const [loaded, setLoaded] = useState<string>();
  return <>
    <span className="calendar-room-photo">
      <CoveWindow />
      {photo && <img src={photo} alt="" onLoad={() => setLoaded(photo)} style={{ opacity: loaded === photo ? 1 : 0 }} />}
    </span>
    <span className="calendar-room-name">{room?.name ?? 'Any stay'}</span>
  </>;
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

export function SearchDate({ label, date, minimum, calendar, onChange, children }: {
  children?: React.ReactNode;
  calendar?: ReturnType<typeof useRoomCalendar>;
  label: string; date: string; minimum: string; onChange(date: ReturnType<typeof parseDate>): void;
}) {
  const formatted = date ? dateLabel.format(new Date(date)) : 'Select date';
  return <DatePicker aria-label={label} value={date ? parseDate(date) : null} minValue={parseDate(minimum)}
    onOpenChange={open => calendar?.setMonth(open ? (date || minimum).slice(0, 7) : '')}
    onChange={value => { if (value) onChange(value); }}>
    <DateField.Group fullWidth>
      <DatePicker.Trigger className="visit-trigger" aria-label={'Choose ' + label.toLowerCase() + ', ' + formatted}>
        {children ?? <StayDate label={label} date={formatted} />}
      </DatePicker.Trigger>
    </DateField.Group>
    <DatePicker.Popover placement="bottom start">
      <Calendar isReadOnly={calendar?.loading} isDateUnavailable={d => !!calendar?.unavailable?.has(d.toString())} aria-label={label} onFocusChange={date => calendar?.setMonth(date.toString().slice(0, 7))}>
        <Calendar.Header>
          <Calendar.NavButton slot="previous" />
          <Calendar.Heading />
          <Calendar.NavButton slot="next" />
        </Calendar.Header>
        <Calendar.Grid>
          <Calendar.GridHeader>{day => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
          <Calendar.GridBody>{day => <Calendar.Cell date={day}>
            {({ formattedDate }) => calendar?.unavailable?.has(day.toString())
              ? <span className="closed-arrival">{formattedDate}<span className="sr-only"> Unavailable</span></span>
              : formattedDate}
          </Calendar.Cell>}</Calendar.GridBody>
        </Calendar.Grid>
      </Calendar>
      {calendar && <p role="status" className="arrival-key">
        {calendar.loading ? 'Checking availability…' : calendar.failed ? 'Couldn’t load availability'
          : calendar.unavailable?.size ? <><span aria-hidden="true" />Unavailable for day visits</> : 'All visit dates available'}
      </p>}
    </DatePicker.Popover>
  </DatePicker>;
}

export function useOvernightCalendar(room: string | undefined, month: string) {
  const [checkIn, setCheckIn] = useState<string>();
  const calendar = useRoomCalendar(room, month, false, undefined, checkIn);
  const unavailableLabel = checkIn ? 'Unavailable for check-out' : 'Unavailable for overnight check-in';
  return {
    onOpenChange: open => {
      if (!open) setCheckIn(undefined);
      calendar.setMonth(open ? month : '');
    },
    onAnchorChange: setCheckIn,
    loading: calendar.loading,
    // A minimum stay can rule out a checkout without blocking longer stays.
    isUnavailable: date => !!(checkIn && date < checkIn) || !!calendar.unavailable?.has(date),
    onFocusChange: date => calendar.setMonth(date.toString().slice(0, 7)),
    renderDay: (date, label) => calendar.unavailable?.has(date.toString())
      ? <span className="closed-arrival">{label}<span className="sr-only"> {unavailableLabel}</span></span>
      : label,
    footer: <p className="arrival-key" role="status">
      {calendar.verifyRange ? 'Select check-out to verify dates'
        : calendar.failed ? 'Couldn’t load availability' : calendar.loading
        ? 'Checking availability…'
        : calendar.unavailable?.size ? <><span aria-hidden="true" />{unavailableLabel}</>
        : checkIn ? 'Choose a check-out date' : 'All overnight check-in dates available'}
    </p>,
  } satisfies NonNullable<React.ComponentProps<typeof StayDateRange>['calendar']>;
}

export default function StaySearch({ separateGuests, dayGuests, onModeChange, showAvailability = true, dayVisit = false, visitHours, multipleHours, roomId, rooms, selectedRoom, search, today, onChange, children }: {
  separateGuests?: boolean; dayGuests?: boolean;
  onModeChange?(mode: BookingMode): void;
  showAvailability?: boolean; dayVisit?: boolean; visitHours?: { start: number; end: number }; multipleHours?: boolean; roomId?: string; rooms: Room[]; selectedRoom?: string;
  children?: React.ReactNode;
  search: Search; today: string; onChange(next: Search): void;
}) {
  const [invalidRange, setInvalidRange] = useState(false);
  const [filter, setFilter] = useState<string>();
  const target = filter ?? selectedRoom;
  const selected = rooms.find(room => room.id === target);
  const calendarRoom = roomId ?? selected?.id ?? 'any';
  const mode = search.all ? 'all' : dayVisit ? 'day' : 'overnight';
  const month = (search.arrival || today).slice(0, 7);
  const room = showAvailability && !search.all ? calendarRoom : undefined;
  const calendar = useRoomCalendar(dayVisit ? room : undefined, month, true, visitHours);
  const overnightCalendar = useOvernightCalendar(dayVisit ? undefined : room, month);
  const range = search.arrival && search.departure
    ? { start: parseDate(search.arrival), end: parseDate(search.departure) } : null;
  const arrival = range ? dateLabel.format(new Date(search.arrival)) : 'Add date';
  const departure = range ? dateLabel.format(new Date(search.departure)) : 'Add date';
  const nights = range ? range.end.compare(range.start) : 0;
  const guests = Number(search.guests);
  const setGuests = (value: string) => onChange({ ...search, guests: value });

  return <form className={showAvailability && !roomId ? 'stay-search cove-search' : 'stay-search'} aria-label={dayVisit ? 'Plan your visit' : 'Plan your stay'} onSubmit={event => event.preventDefault()}>
    <div className="stay-fields">
      {onModeChange ? <Select className="stay-mode" aria-label="Stay type" value={mode} onChange={key => {
        if (key !== 'all' && key !== 'overnight' && key !== 'day') return;
        setInvalidRange(false);
        overnightCalendar.onAnchorChange(undefined);
        setFilter(undefined);
        onModeChange(key);
      }}>
        <Select.Trigger>
          <span className="stay-caption">Stay type</span>
          <Select.Value className="stay-value" />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover placement="bottom start" className="stay-mode-menu">
          <ListBox>
            <ListBox.Item id="all" textValue="All">All<ListBox.ItemIndicator /></ListBox.Item>
            <ListBox.Item id="overnight" textValue="Overnight">Overnight<ListBox.ItemIndicator /></ListBox.Item>
            <ListBox.Item id="day" textValue="Day use">Day use<ListBox.ItemIndicator /></ListBox.Item>
          </ListBox>
        </Select.Popover>
      </Select> : <CoveWindow />}
      {search.all && range ? <div className="compare-dates">
        <SearchDate label={separateGuests ? "Overnight check-in" : "Arrival"} date={search.arrival} minimum={today} onChange={date =>
          onChange({ ...search, arrival: date.toString(), departure: date.add({ days: nights }).toString() })} />
        <span className="stay-length">{nights} {nights === 1 ? 'night' : 'nights'}</span>
        <SearchDate label="Overnight checkout" date={search.departure} minimum={range.start.add({ days: 1 }).toString()}
          onChange={date => onChange({ ...search, departure: date.toString() })} />
      </div> : dayVisit ? <div className="visit-search">
        <SearchDate label="Visit date" date={search.arrival} minimum={today} calendar={showAvailability ? calendar : undefined}
          onChange={date => onChange({ ...search, arrival: date.toString(), departure: date.toString() })} />
        {!multipleHours && visitHours && <span className="visit-hours">
          <span className="stay-caption">Visit hours</span>
          <span>{time(visitHours.start)} – {time(visitHours.end)}</span>
        </span>}
      </div> : <StayDateRange minimumDate={parseDate(today)} isDisabled={false} value={range}
        calendar={showAvailability ? {
          header: !roomId && rooms.length > 0 && (
            <Select className="calendar-room" aria-label="Check availability for" fullWidth value={calendarRoom}
              onChange={key => key && setFilter(String(key))}>
              <Select.Trigger>
                <Select.Value>{() => <CalendarRoom room={selected} />}</Select.Value>
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover className="calendar-rooms"><ListBox>
                <ListBox.Item id="any" textValue="Any stay"><CalendarRoom /><ListBox.ItemIndicator /></ListBox.Item>
                {rooms.map(room => <ListBox.Item key={room.id} id={room.id} textValue={room.name}>
                  <CalendarRoom room={room} /><ListBox.ItemIndicator />
                </ListBox.Item>)}
              </ListBox></Select.Popover>
            </Select>
          ),
          ...overnightCalendar,
        } : undefined}
        trigger={{
          label: 'Choose stay dates, check-in ' + arrival + ', check-out ' + departure,
          content: <>
            <StayDate label="Check-in" date={arrival} />
            <span className="stay-length">{nights > 0 ? nights + (nights === 1 ? ' night' : ' nights') : '–'}</span>
            <StayDate label="Check-out" date={departure} />
          </>,
        }}
        onChange={next => {
          if (!next || next.start.compare(next.end) >= 0) return setInvalidRange(true);
          setInvalidRange(false);
          onChange({ ...search, arrival: next.start.toString(), departure: next.end.toString() });
        }}
      />}
      <div className="party-size">
        <label className="stay-caption" htmlFor="guest-count">{separateGuests ? (dayGuests ? 'Day guests' : 'Overnight guests') : 'Guests'}</label>
        <div className="party-controls">
          <button type="button" aria-label="Remove guest" disabled={guests <= 1}
            onClick={() => setGuests(String(Math.max(1, guests - 1)))}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path d="M2 8h12" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
          <input id="guest-count" type="number" inputMode="numeric" required min="1" value={search.guests}
            onChange={event => setGuests(event.target.value)} />
          <button type="button" aria-label="Add guest" onClick={() => setGuests(String(guests + 1))}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path d="M2 8h12M8 2v12" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
    {invalidRange && !dayVisit && <p className="warning date-warning" role="alert">Choose a check-out date after check-in.</p>}
    {children}
  </form>;
}
