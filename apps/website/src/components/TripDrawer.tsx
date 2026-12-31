import { Drawer } from '@heroui/react/drawer';
import type { ReactNode } from 'react';
import { StayDateRange } from '@fedenia/shared/stay-date-range';
import { parseDate } from '@internationalized/date';
import type { Room, Search } from '../lib/booking-preview';
import { money, roomPath, time, tripDate } from '../lib/room-details';
import { SearchDate, useOvernightCalendar } from './StaySearch';
import type { useBookingQuote } from './useBookingQuote';
import QuantityStepper from './QuantityStepper';
import { GuestExtras, PromoCode } from './GuestExtras';
import { useRoomCalendar } from './useRoomCalendar';
import type { Trip } from './Checkout';

type Quote = ReturnType<typeof useBookingQuote>;
type GroupProps = {
  group: Quote;
  today: string;
  checkoutEnabled: boolean;
  change(search: Search): void;
  quantity(room: Room, group: Quote): ReactNode;
  extras(group: Quote, next: Quote['extras']): void;
  clearUnavailable(group: Quote): void;
  remove(): void;
};

function TripGroup({ group, today, checkoutEnabled, change, quantity, extras, clearUnavailable, remove }: GroupProps) {
  const { search, trip, lines, sleeps, loading, problem } = group;
  const { arrival, departure, guests } = search;
  const day = arrival === departure;
  const label = day ? 'Day visit' : 'Overnight stay';
  const nights = (Date.parse(departure) - Date.parse(arrival)) / 86400000;
  const hours = group.visit ?? search.visit ?? lines[0];
  const rooms = Object.keys(group.requested).filter(id => group.requested[id] > 0);
  const calendar = useOvernightCalendar(day ? undefined : rooms.length === 1 ? rooms[0] : 'any', arrival.slice(0, 7));
  const visitCalendar = useRoomCalendar(day && rooms.length === 1 ? rooms[0] : undefined, arrival.slice(0, 7), true, search.visit);
  return <section className="trip-group" aria-label={label}>
    <div className="trip-heading row">
      <h3 className={day ? 'trip-sun' : 'trip-moon'}>{label}</h3>
      {!day && <span>{nights} {nights === 1 ? 'night' : 'nights'}</span>}
    </div>
    <div className="trip-dates">
      {day ? <SearchDate calendar={rooms.length === 1 ? visitCalendar : undefined} label="Visit date" date={arrival} minimum={today}
        onChange={date => change({ ...search, arrival: date.toString(), departure: date.toString() })}>
        <span>Visit date</span>
        <strong>{tripDate(arrival)}</strong>
        {hours && <small>{time(hours.start)} – {time(hours.end)}</small>}
      </SearchDate> : <StayDateRange minimumDate={parseDate(today)} isDisabled={false} calendar={calendar}
        value={{ start: parseDate(arrival), end: parseDate(departure) }}
        trigger={{
          label: 'Choose stay dates, check-in ' + tripDate(arrival) + ', check-out ' + tripDate(departure),
          content: <>
            <span className="trip-endpoint">
              <span>Check-in</span>
              <strong>{tripDate(arrival)}</strong>
              {hours && <small>{time(hours.start)}</small>}
            </span>
            <span className="trip-endpoint">
              <span>Check-out</span>
              <strong>{tripDate(departure)}</strong>
              {hours && <small>{time(hours.end)}</small>}
            </span>
          </>,
        }}
        onChange={range => {
          if (!range || range.start.compare(range.end) >= 0) return;
          change({ ...search, arrival: range.start.toString(), departure: range.end.toString() });
        }}
      />}
    </div>
    <div className="trip-party row">
      <span>{day ? 'Day guests' : 'Overnight guests'}</span>
      <div className="room-controls">
        <QuantityStepper name={day ? 'day guest' : 'overnight guest'} count={Number(guests)} minimum={1}
          limit={Math.max(1, sleeps)} onChange={(_, count) => change({ ...search, guests: String(count) })} />
      </div>
    </div>
    {loading && <p role="status" className="trip-loading">Checking availability…</p>}
    {lines.map(line => (
      <div className="stay-item" key={line.id}>
        <a href={roomPath('accommodation', line.id)}>
          {line.photos[0] && <img key={line.photos[0].thumbnail} loading="lazy" src={line.photos[0].thumbnail} alt=""
            onError={event => { event.currentTarget.hidden = true; }} />}
          <span>{line.name}</span>
          {day ? <small>{money(line.stayPrice)} per visit</small> : line.prices?.map(night =>
            <small key={night.date}>{tripDate(night.date)} · {money(night.price)}{night.percent !== 0 && ' (' + (night.percent > 0 ? '+' : '') + night.percent + '%)'}</small>)}
        </a>
        <div className="row">
          <div className="room-controls">{quantity(line, group)}</div>
          <strong>{money(line.subtotal)}</strong>
        </div>
      </div>
    ))}
    {checkoutEnabled && <details className="trip-options">
      <summary>Optional extras</summary>
      <GuestExtras addons={group.addons} rooms={lines.map(line => line.id)}
        value={group.extras} set={next => extras(group, next)} />
    </details>}
    {trip.adjustments?.map((item, i) => <p className="row trip-charge" key={i}>{item.label}<b>{money(item.total)}</b></p>)}
    {!group.ready && !!group.fee && <p className="row trip-charge">Extra guests <b>{money(group.fee)}</b></p>}
    {problem && <p className="warning" role="alert">{problem} {group.retry && <button type="button" className="group-action" onClick={group.retry}>Retry</button>}</p>}
    {!loading && lines.length > 0 && (group.missing || group.limited.length > 0) &&
      <button className="group-action" type="button" onClick={() => clearUnavailable(group)}>Keep available spaces</button>}
    {!loading && <div className="trip-actions row">
      <small>{sleeps > 0 && 'Capacity · ' + sleeps + (sleeps === 1 ? ' guest' : ' guests')}</small>
      <button type="button" className="group-action" aria-label={'Remove ' + label.toLowerCase()} onClick={remove}>Remove</button>
    </div>}
  </section>;
}

type Props = Pick<GroupProps, 'today' | 'checkoutEnabled' | 'quantity' | 'extras' | 'clearUnavailable'> & {
  open: boolean;
  setOpen(open: boolean): void;
  stay?: Quote;
  day?: Quote;
  primary: Quote;
  change(group: Quote, search: Search): void;
  remove(group: Quote): void;
  addGroup?: ReactNode;
  proceed(trip: Trip): void;
};

export default function TripDrawer({ open, setOpen, stay, day, primary, change, remove, addGroup, proceed, ...props }: Props) {
  const groups = [stay, day].filter((group): group is Quote => !!group);
  const mixed = !!stay && !!day;
  const title = mixed ? 'Your trip' : stay ? 'Your stay' : 'Your visit';
  const total = groups.reduce((sum, group) => sum + group.trip.total, 0);
  const deposit = groups.reduce((sum, group) => sum + group.trip.deposit, 0);
  const loading = groups.some(group => group.loading || group.checking);
  const problem = groups.some(group => group.problem);
  const ready = groups.every(group => group.ready);
  const trip: Trip = mixed ? { ...stay.trip, dayVisit: day.trip } : primary.trip;
  const amount = loading ? 'Checking…' : problem ? 'Review needed' : money(total);
  return <Drawer isOpen={open} onOpenChange={setOpen}>
    <Drawer.Trigger className="trip-toggle" aria-label={'View trip, ' + amount}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6Z"/><path d="M15 6v12" strokeDasharray="2 3"/>
      </svg>
      View trip <strong>{amount}</strong>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m7 4 6 6-6 6"/></svg>
    </Drawer.Trigger>
    <Drawer.Backdrop className="trip-backdrop">
      <Drawer.Content placement="right">
        <Drawer.Dialog className="trip-panel" aria-label={title}>
          <Drawer.Header className="folio-cover">
            <Drawer.CloseTrigger aria-label="Close trip">
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12H3m7-7-7 7 7 7" />
              </svg>
            </Drawer.CloseTrigger>
            <Drawer.Heading>{title}</Drawer.Heading>
          </Drawer.Header>
          <Drawer.Body id="quote">
            {groups.map(group => <TripGroup {...props} key={group === day ? 'day' : 'overnight'} group={group}
              change={next => change(group, next)} remove={() => remove(group)} />)}
            {addGroup && <div className="trip-add">{addGroup}</div>}
            {props.checkoutEnabled && groups.filter(group => group === primary || group.extras.code).map(group =>
              <details className="trip-options promo" key={group === day ? 'day' : 'overnight'}><summary>Promotion code{mixed && (group === day ? ' · Day visit' : ' · Overnight stay')}</summary>
                <PromoCode value={group.extras} set={next => props.extras(group, next)}
                group={mixed ? (group === day ? 'Day visit' : 'Overnight stay') : undefined} /></details>)}
            {!loading && !problem && <div className="folio-slip">
              {mixed && <>
                <p className="row">Overnight stay <b>{money(stay.trip.total)}</b></p>
                <p className="row">Day visit <b>{money(day.trip.total)}</b></p>
              </>}
              <p className="row">Deposit due now ({trip.depositPercent}%) <b>{money(deposit)}</b></p>
              <p className="row">Balance on arrival <span>{money(total - deposit)}</span></p>
              {trip.terms && <p className="trip-terms">{trip.terms}</p>}
            </div>}
          </Drawer.Body>
          <Drawer.Footer>
            <p className="row total" aria-live="polite">{mixed ? 'Booking total' : day ? 'Visit total' : 'Stay total'} <span>{amount}</span></p>
            {props.checkoutEnabled && <button type="button" className="checkout-primary" disabled={!ready}
              onClick={() => proceed(trip)}>Continue to checkout <span aria-hidden="true">→</span></button>}
          </Drawer.Footer>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  </Drawer>;
}
