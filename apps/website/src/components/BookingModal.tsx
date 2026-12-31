import { useState } from 'react';
import { Modal } from '@heroui/react/modal';
import { parseDate } from '@internationalized/date';
import { StayDateRange } from '@fedenia/shared/stay-date-range';
import type { Space } from '../lib/spaces';
import { manilaToday, validateSearch, visitOptions, visitKey } from '../lib/booking-preview';
import { money, time, tripDate } from '../lib/room-details';
import { useAvailability } from './useAvailability';
import { useBookingQuote, type Cart, type Draft } from './useBookingQuote';
import { useRoomCalendar } from './useRoomCalendar';
import { SearchDate, useOvernightCalendar } from './StaySearch';
import QuantityStepper from './QuantityStepper';

type Props = {
  space: Space;
  initialMode: keyof Cart;
  cart: Cart;
  checkoutEnabled: boolean;
  close(): void;
  submit(mode: keyof Cart, group: Draft): void;
};

function initialFields(space: Space, saved?: Draft) {
  return {
    arrival: saved?.search.arrival ?? '',
    departure: saved?.search.departure ?? '',
    guests: Number(saved?.search.guests ?? Math.min(2, space.sleeps)),
    count: saved?.selection[space.id] || 1,
    interval: saved?.search.visit,
  };
}

const displayDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function DateLabel({ label, value }: { label: string; value: string }) {
  return <span className="picker-date">
    <span>{label}<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg></span>
    <strong>{value ? displayDate.format(new Date(value)) : 'Select date'}</strong>
  </span>;
}

export default function BookingModal({ space, initialMode, cart, checkoutEnabled, close, submit }: Props) {
  const today = manilaToday();
  const [mode, switchMode] = useState(initialMode);
  const day = mode === 'day';
  const saved = cart[mode];
  const [fields, setFields] = useState(() => ({
    overnight: initialFields(space, cart.overnight),
    day: initialFields(space, cart.day),
  }));
  function update(patch: Partial<ReturnType<typeof initialFields>>) {
    setFields(prev => ({ ...prev, [mode]: { ...prev[mode], ...patch } }));
  }
  const { arrival, departure, guests, count, interval } = fields[mode];
  const month = (arrival || today).slice(0, 7);
  const overnight = useOvernightCalendar(day || saved ? undefined : space.id, month);
  const calendar = useRoomCalendar(day && !saved ? space.id : undefined, month, true, interval);
  const search = { arrival, departure, guests: String(guests), visit: interval };
  const { error, nights } = validateSearch(search, today);
  const available = useAvailability(arrival, departure, !error);
  const { visits, visit: selected } = visitOptions(available.options ?? [], interval, space.id);
  const windows = Array.from(visits.values());
  const draft = { search: { ...search, visit: interval ?? selected },
    selection: { ...saved?.selection, [space.id]: count }, extras: saved?.extras ?? {} };
  const group = useBookingQuote(draft.search, draft, available, today, checkoutEnabled, day ? cart.overnight : undefined);
  const room = group.options.find(r => r.id === space.id);
  const limit = room?.available ?? 0;
  const message = !arrival ? ''
    : day && saved && available.options && !room ? 'This space is unavailable during your existing visit hours.'
    : room?.started ? 'This visit has already started.' : group.problem;
  const ready = !!arrival && !message && !!room && limit >= count && (!checkoutEnabled || group.ready);
  const photo = space.photos[0]?.thumbnail;
  return <Modal isOpen onOpenChange={open => { if (!open) close(); }}>
    <Modal.Backdrop className="booking-shade" isDismissable>
      <Modal.Container className="booking-container" scroll="inside">
        <Modal.Dialog className="booking-picker" aria-label={'Book ' + space.name}>
          <Modal.CloseTrigger aria-label="Close booking" />
          <Modal.Header className="picker-heading">
            {photo && <img src={photo} alt="" />}
            <div><Modal.Heading>{space.name}</Modal.Heading>
              <p>Up to {space.sleeps} {space.sleeps === 1 ? 'guest' : 'guests'} per unit</p>
            </div>
          </Modal.Header>
          <Modal.Body className="picker-fields">
            {space.overnight && space.dayUse && <div className="picker-modes" role="group" aria-label="Stay type">
              <button type="button" className="night-choice" aria-pressed={!day} onClick={() => switchMode('overnight')}>Overnight</button>
              <button type="button" className="day-choice" aria-pressed={day} onClick={() => switchMode('day')}>Day use</button>
            </div>}
            {saved ? <div className="shared-dates">
              <strong>{tripDate(arrival)}{day ? interval && ' · ' + time(interval.start) + ' – ' + time(interval.end) : ' – ' + tripDate(departure)}</strong>
              <p>Shared dates · Edit in trip review</p>
            </div> : <div className="picker-dates">
              {day ? <SearchDate label="Visit date" minimum={today} date={arrival} calendar={calendar}
                onChange={value => update({ interval: undefined, arrival: value.toString(), departure: value.toString() })}>
                <DateLabel label="Visit date" value={arrival} />
              </SearchDate> : <StayDateRange minimumDate={parseDate(today)} isDisabled={false} calendar={overnight}
                value={arrival ? { start: parseDate(arrival), end: parseDate(departure) } : null}
                trigger={{ label: 'Choose stay dates', content: <>
                  <DateLabel label="Check-in" value={arrival} />
                  <svg className="picker-wave" viewBox="0 0 56 10" fill="none" aria-hidden="true">
                    <path d="M1 5 Q7.75 -2 14.5 5 T28 5 T41.5 5 T55 5" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                  <DateLabel label="Check-out" value={departure} />
                </> }}
                onChange={range => {
                  if (range && range.end.compare(range.start) > 0)
                    update({ arrival: range.start.toString(), departure: range.end.toString() });
                }} />}
            </div>}
            {day && !saved && selected && (windows.length > 1 ? <label>Visit hours
              <select value={visitKey(selected)} onChange={e => update({ interval: windows.find(v => visitKey(v) === e.target.value) })}>
                {windows.map(v => <option key={visitKey(v)} value={visitKey(v)}>{time(v.start)} – {time(v.end)}</option>)}
              </select>
            </label> : <p>Visit hours · {time(selected.start)} – {time(selected.end)}</p>)}
            {[{ label: saved ? 'Total guests' : 'Guests', name: 'guest', value: guests, set: (guests: number) => update({ guests }),
                max: room && group.sleeps ? group.sleeps : space.sleeps * count },
              ...(limit > 1 || count > 1 ? [{ label: 'Units', name: 'unit', value: count, set: (count: number) => update({ count }), max: limit }] : [])
            ].map(field => <div className="row" key={field.name}>
              <span>{field.label}</span><div className="room-controls">
                <QuantityStepper name={field.name} count={field.value} minimum={1} limit={field.max}
                  onChange={(_, value) => field.set(value)} />
              </div>
            </div>)}
          </Modal.Body>
          <Modal.Footer className="picker-footer">
            <div aria-live="polite">
              {message ? <p className="warning">{message} {group.retry && <button className="group-action" onClick={group.retry}>Retry</button>}</p>
                : ready ? <>
                  <p className="row"><strong>{day ? 'Visit total' : 'Stay total'}{!day && ' · ' + nights + (nights === 1 ? ' night' : ' nights')}</strong><b>{money(group.trip.total)}</b></p>
                  <p className="row">Deposit due now <span>{money(group.trip.deposit)}</span></p>
                </> : arrival ? 'Checking availability…' : null}
            </div>
            <button type="button" className="checkout-primary" disabled={!ready}
              onClick={() => submit(mode, { ...draft, search: { ...search, visit: group.visit } })}>Continue</button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  </Modal>;
}
