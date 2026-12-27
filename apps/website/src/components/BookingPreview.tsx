import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';
import TripDrawer from './TripDrawer';
import { NoAvailability } from './NoAvailability';
import QuantityStepper, { RoomQuantity } from './QuantityStepper';
import type { Selection as Extras } from '../../../../supabase/functions/_shared/demo/commerce';
import { useBookingQuote, type Cart, type Draft } from './useBookingQuote';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Checkout, { resumeCheckout, type CheckoutDraft, type Trip } from './Checkout';
import { ResultsSkeleton, RoomSkeleton } from './BookingSkeleton';
import StaySearch, { SearchDate } from './StaySearch';
import { spaceTitle } from '../lib/spaces';
import RoomGallery, { RoomPhoto } from './RoomGallery';
import { useAvailability } from './useAvailability';
import { time, money, roomPath, tripDate } from '../lib/room-details';
import { groupOffers, type BookingMode, type Room, availableAlternative, changeMode, addDays, validateSearch, manilaToday, type Search, type Selection, visitKey, type Visit } from '../lib/booking-preview';

const checkoutEnabled = import.meta.env.DEV && import.meta.env.DEV_CHECKOUT &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

const shortDate = (date: string) => new Date(date).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

function savedStay(today: string): { search: Search; cart: Cart } {
  try {
    const saved = JSON.parse(sessionStorage.getItem('guest-stay') ?? 'null');
    const search: Search & { window?: unknown } = saved?.search;
    if (search && !search.window && typeof search.guests === 'string' && !validateSearch(search, today).error) {
      if (search.stayNights != null && (!Number.isSafeInteger(search.stayNights) || search.stayNights < 1 ||
        validateSearch(changeMode(search, false), today).error)) delete search.stayNights;
      if (search.dayDate && validateSearch({ ...search, arrival: search.dayDate, departure: search.dayDate }, today).error) {
        delete search.dayDate;
      }
      const cart: Cart = {};
      for (const key of ['overnight','day'] as const) {
        const current = !search.all && (search.arrival === search.departure) === (key === 'day');
        const draft: Draft = saved.cart?.[key] ?? (current && {search,selection:saved.selection,extras:{}});
        if (draft?.selection && !validateSearch(draft.search, today).error &&
          (draft.search.arrival === draft.search.departure) === (key === 'day') &&
          Object.values(draft.selection).some(n => n > 0) &&
          Object.values(draft.selection).every(n => Number.isSafeInteger(n) && n >= 0)) cart[key] = draft;
      }
      return { search, cart };
    }
  } catch {
    // Storage may be disabled or contain an outdated preview.
  }
  return {
    search: { all: true, arrival: addDays(today, 1), departure: addDays(today, 2), guests: '2' },
    cart: {},
  };
}

function groupSearch(search: Search, cart: Cart, mode: BookingMode, visit?: Visit): Search {
  if (mode === 'all') {
    const range = changeMode(cart.overnight?.search ?? search, false);
    return { ...range, all: true, dayDate: cart.day?.search.arrival ?? search.dayDate,
      guests: cart.overnight?.search.guests ?? cart.day?.search.guests ?? range.guests };
  }
  if (cart[mode]) return cart[mode].search;
  const next = changeMode(search, mode === 'day');
  if (mode === 'day' && search.dayDate) next.arrival = next.departure = search.dayDate;
  if (cart[mode === 'day' ? 'overnight' : 'day']) next.guests = '1';
  return { ...next, visit };
}

function initialStay(today: string) {
  const saved = savedStay(today);
  const mode = new URLSearchParams(location.search).get('mode');
  if (mode === 'all' || mode === 'day' || mode === 'overnight') {
    saved.search = groupSearch(saved.search, saved.cart, mode);
  }
  return saved;
}

function subscribeToRoute(update: () => void) {
  document.addEventListener('astro:after-swap', update);
  return () => document.removeEventListener('astro:after-swap', update);
}

export default function BookingPreview() {
  const banner = useSyncExternalStore(subscribeToRoute, () => document.getElementById('booking-title'));
  const roomId = banner?.dataset.room;
  const [trip, setTrip] = useState<Trip | null>(() => checkoutEnabled ? resumeCheckout() : null);
  const [draft, setDraft] = useState<CheckoutDraft>();
  const [open, setOpen] = useState(false);
  if (trip) return <Checkout trip={trip} draft={draft} close={next => {
    setDraft(next);
    setOpen(!!next);
    setTrip(null);
  }} />;
  const id = roomId === 'stay' ? new URLSearchParams(location.search).get('room') || 'missing' : roomId;
  return <ChooseStay banner={banner} roomId={id} open={open} setOpen={setOpen} proceed={setTrip} />;
}

function visitLabel(visit: Visit) {
  const label = { day: 'Day use', hourly: 'Hourly', fixed: 'Fixed duration' }[visit.kind];
  return label + ' · ' + time(visit.start) + ' – ' + time(visit.end);
}

function Alternative({ search, party, roomId, switchMode }: {
  search: Search; party: number; roomId?: string; switchMode(mode: BookingMode, visit?: Visit): void;
}) {
  const day = search.arrival !== search.departure;
  const next = changeMode(search, day);
  const result = useAvailability(next.arrival, next.departure, true);
  if (!result.options || result.maintenance) return null;
  const match = availableAlternative(result.options, party, roomId);
  if (!match) return null;
  return <button type="button" className="alternative-stay" onClick={() => switchMode(day ? 'day' : 'overnight', match.visit)}>
    {day ? 'View day visits' : 'View overnight stays'} · {shortDate(next.arrival)}
    {!day && ' – ' + shortDate(next.departure)}
  </button>;
}

const rateDates = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

function RateChoices({ rates, nights, cart, choose, dayDate, search }: {
  rates: Room[]; nights: number; cart: Cart; dayDate: string; search: Search; choose(room: Room, count: number, button: HTMLButtonElement): void;
}) {
  return <ul className="rate-choices" aria-label="Booking options">
    {rates.map(rate => {
      const type = rate.visit ? 'Day visit' : 'Overnight stay';
      const draft = rate.visit ? cart.day : cart.overnight;
      const otherHours = rate.visit && draft?.search.visit && visitKey(rate.visit) !== visitKey(draft.search.visit);
      const count = draft?.selection[rate.id] ?? 0;
      const dates = rate.visit ? tripDate(dayDate) : rateDates.formatRange(new Date(search.arrival), new Date(search.departure));
      const hours = time(rate.start) + ' – ' + time(rate.end);
      const price = money(rate.stayPrice);
      const duration = nights === 1 ? '1 night' : nights + ' nights';
      const unavailable = nights < rate.minimum ? rate.minimum + ' nights minimum'
        : rate.started ? 'Closed' : 'Sold out';
      return <li key={rate.visit ? visitKey(rate.visit) : 'overnight'} className={rate.visit ? 'day-rate' : 'night-rate'}>
        <div className="rate-info">
          <strong>{rate.visit ? 'Day visit' : 'Overnight'}</strong>
          {!rate.visit && <span> · {duration}</span>}
          <small>{dates}</small>
          <small>{hours}</small>
        </div>
        {otherHours ? <span className="rate-status">Different visit hours</span>
          : rate.available > 0 ? <div className="rate-action">
          {count ? <div className="room-controls">
            <QuantityStepper name={type + ', ' + rate.name} count={count} limit={rate.available}
              onChange={(button, next) => choose(rate, next, button)} />
          </div> : <button type="button" onClick={event => choose(rate, 1, event.currentTarget)}
            aria-label={`Select ${type}, ${rate.name}, ${price}, ${dates}, ${hours}${rate.visit ? '' : ', ' + duration}`}>
            <span>{price}</span>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10h14M10 3v14" />
            </svg>
          </button>}
          <small>{count ? price + ' each' : rate.available + ' available'}</small>
        </div> : <span className="rate-status">{unavailable}</span>}
      </li>;
    })}
  </ul>;
}

function ChooseStay({ banner, roomId, proceed, open, setOpen }: {
  banner: HTMLElement | null; roomId?: string; proceed(trip: Trip): void;
  open: boolean; setOpen(value: boolean): void;
}) {
  const today = manilaToday();
  const [initial] = useState(() => initialStay(today));
  const [search, setSearch] = useState(initial.search);
  const [cart, setCart] = useState(initial.cart);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (roomId) return;
    const header = document.querySelector<HTMLElement>('.site-header');
    const form = document.querySelector<HTMLElement>('.stay-search');
    if (!header || !form) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      root.setProperty('--book-header', header.offsetHeight + 'px');
      root.setProperty('--book-search', form.offsetHeight + 'px');
    });
    observer.observe(header);
    observer.observe(form);
    return () => {
      observer.disconnect();
      root.removeProperty('--book-header');
      root.removeProperty('--book-search');
    };
  }, [roomId, banner]);
  const focusTarget = useRef<Element | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 3000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    const target = focusTarget.current;
    if (!target) return;
    if (target.isConnected) {
      const controls = target.querySelectorAll<HTMLButtonElement>('button:enabled');
      controls[controls.length - 1]?.focus({ preventScroll: true });
    } else {
      document.querySelector<HTMLElement>('.trip-panel .drawer__close-trigger, .trip-toggle, .room-choice .room-action')?.focus({preventScroll:true});
    }
    focusTarget.current = null;
  }, [cart]);

  const { nights = 0, party, error } = validateSearch(search, today);
  const all = !!search.all;
  const dayOnly = search.arrival === search.departure;
  // In All, the search guest count controls the overnight group once both are selected.
  const timed = dayOnly || (all && !!cart.day && !cart.overnight);
  const active = timed ? 'day' : 'overnight';
  const other = timed ? 'overnight' : 'day';
  const companion = cart[other];
  const activeSearch = cart[active]?.search ?? search;
  const overnight = dayOnly ? cart.overnight?.search : search;
  const dayDate = dayOnly ? search.arrival : cart.day?.search.arrival ?? (all ? search.dayDate ?? search.arrival : undefined);
  const stays = useAvailability(overnight?.arrival ?? '', overnight?.departure ?? '', !error && !!overnight);
  const days = useAvailability(dayDate ?? '', dayDate ?? '', !error && !!dayDate);
  const result = timed ? days : stays;
  const primary = dayOnly ? days : stays;
  const groups = all ? groupOffers(stays.options ?? [], days.options ?? []) : [];
  const compared = roomId ? groups.filter(group => group.room.id === roomId) : groups;
  const current = useBookingQuote(activeSearch, cart[active], result, today, checkoutEnabled, timed ? companion : undefined, all ? undefined : roomId);
  const partner = useBookingQuote(companion?.search ?? search, companion, timed ? stays : days, today, checkoutEnabled, timed ? undefined : cart.overnight);
  const { visits, visit, options, selection, limited, lines, extras } = current;
  const modes = primary.modes ?? (all ? days.modes : undefined);
  const supports = (ids?: string[]) => !!ids && (roomId ? ids.includes(roomId) : ids.length > 0);
  const canVisit = supports(modes?.day);
  const canStay = supports(modes?.overnight);

  function changeSearch(next: Search) {
    setFeedback('');
    setSearch(next);
    if (!cart[active]) return;
    if (!all) {
      setCart({ ...cart, [active]: { ...cart[active], search: next } });
      return;
    }
    const updated = { ...cart };
    if (cart.overnight) updated.overnight = { ...cart.overnight, search: changeMode(next, false) };
    // The overnight range never changes an explicitly chosen visit date.
    if (cart.day && timed) updated.day = {
      ...cart.day, search: { ...cart.day.search, guests: next.guests },
    };
    setCart(updated);
  }
  function updateDraft(next: Search, quantities: Selection, choices: Extras) {
    const key = next.arrival === next.departure ? 'day' : 'overnight';
    const draft = Object.values(quantities).some(n => n > 0)
      ? {search:next, selection:quantities, extras:choices} : undefined;
    const updated = { ...cart, [key]: draft };
    setCart(updated);
    if (all && (updated.overnight || updated.day)) setSearch(groupSearch(search, updated, 'all'));
    if (!all && key === active) setSearch(next);
    if (!updated.day && !updated.overnight) setOpen(false);
  }
  function changeGroup(group: typeof current, next: Search) {
    updateDraft(next, group.requested, group.extras);
  }
  function switchMode(mode: BookingMode, session?: Visit) {
    setFeedback('');
    setSearch(groupSearch(search, cart, mode, session));
  }
  function chooseRate(room: Room, count: number, button: HTMLButtonElement) {
    const day = !!room.visit;
    const mode = day ? 'day' : 'overnight';
    const draft = cart[mode];
    const next = groupSearch(search, cart, mode, room.visit);
    if (button === document.activeElement) focusTarget.current = button.closest('.rate-action');
    updateDraft(next, { ...draft?.selection, [room.id]: count }, draft?.extras ?? {});
    setFeedback(room.name + (count ? ' × ' + count + ' · ' : ' removed from ') + (day ? 'Day visit' : 'Overnight stay'));
  }
  // A catalog link sets the initial mode. Later choices belong to this tab's cart.
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has('mode')) return;
    url.searchParams.delete('mode');
    history.replaceState(history.state, '', url);
  }, []);
  // A saved cart may point at a different space, or a rate that was retired.
  useEffect(() => {
    if (canVisit && !canStay && !dayOnly) switchMode('day');
    if (canStay && !canVisit && (dayOnly || all)) switchMode('overnight');
  }, [canVisit, canStay, dayOnly, all]);
  const capacity = options.reduce((sum, room) => sum + room.available * room.sleeps, 0);
  const saved = error ? null : JSON.stringify({ search, cart });
  useEffect(() => {
    if (!saved) return;
    try {
      sessionStorage.setItem('guest-stay', saved);
    } catch {
      // Room links still work without session storage.
    }
  }, [saved]);

  useEffect(() => {
    function restoreStay(event: PageTransitionEvent) {
      if (!event.persisted) return;
      const stay = initialStay(manilaToday());
      setFeedback('');
      setSearch(stay.search);
      setCart(stay.cart);
    }
    window.addEventListener('pageshow', restoreStay);
    return () => window.removeEventListener('pageshow', restoreStay);
  }, []);

  const stayGroup = cart.overnight ? (timed ? partner : current) : undefined;
  const dayGroup = cart.day ? (timed ? current : partner) : undefined;
  const primaryGroup = cart[active] ? current : companion ? partner : undefined;
  const hasStay = lines.length > 0;
  useEffect(() => {
    const dismiss = () => setOpen(false);
    document.addEventListener('astro:before-swap', dismiss);
    return () => document.removeEventListener('astro:before-swap', dismiss);
  }, [setOpen]);

  const currentRoom = roomId ? (all ? compared[0]?.room : options.find(room => room.id === roomId)) : undefined;
  const tooShort = currentRoom && nights < currentRoom.minimum;

  useEffect(() => {
    if (banner) document.title = (currentRoom?.name ?? 'Plan your stay') + ' | Fedenia Cove';
  }, [banner, currentRoom?.name]);

  function quantity({ id, name, available }: Room, group = current) {
    const count = group.selection[id] ?? 0;
    const bookingLabel = group.visit ? 'visit' : 'stay';
    function change(button: HTMLButtonElement, next: number) {
      if (button === document.activeElement && (!count || !next || next === available)) {
        focusTarget.current = button.closest('.room-controls');
      }
      updateDraft({ ...group.search, visit: group.visit }, { ...group.selection, [id]: next }, group.extras);
      setFeedback(next === 0 ? name + ' removed from your ' + bookingLabel
        : name + (next > count ? ' added' : ' updated') + ' · ' + next + ' in your ' + bookingLabel);
    }

    return <RoomQuantity dayVisit={!!group.visit} name={name} count={count} limit={available} onChange={change} />;
  }

  const loading = !error && ((!primary.error && !primary.options) || (all && !days.error && !days.options));
  const maintenance = primary.maintenance || (all && days.maintenance);
  const noRates = all && !error && !loading && !maintenance && !days.error && !stays.error &&
    !compared.some(group => group.rates.some(rate => rate.available > 0));
  const showResults = !roomId && (all ? compared.length > 0 && !noRates : capacity > 0);
  const cards = all ? compared : options.map(room => ({room, rates: [room]}));
  const missingHours = timed && !visit && visits.size > 0;
  const unavailable = !all && result.options && party && !result.maintenance && !missingHours && !tooShort &&
    (roomId ? !currentRoom?.available : capacity === 0);
  function openGroup(key: 'day' | 'overnight', label: string) {
    if (roomId) return <a className="group-action" data-astro-reload href={'/book/?mode=' + key}>{label}</a>;
    return <button className="group-action" type="button" onClick={() => {
      setOpen(false);
      switchMode(key);
      const form = document.querySelector<HTMLElement>('.stay-search');
      form?.closest('main')?.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      form?.querySelector<HTMLButtonElement>('.visit-trigger, .date-range-picker__trigger')?.focus({preventScroll:true});
    }}>{label}</button>;
  }
  const editing = !all && !!companion && !cart[active];
  const booking = <>
    {currentRoom && banner && createPortal(currentRoom.name, banner)}
    <div className="stay-feedback" role="status" aria-atomic="true">
      {feedback && <div className="stay-toast" key={feedback}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="12" fill="currentColor" />
          <path d="m7 12 3.5 3.5L17 9" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {feedback}
      </div>}
    </div>
    <StaySearch separateGuests={!!companion || (all && !!cart.day)} dayGuests={timed}
      onModeChange={canStay && canVisit ? switchMode : undefined} dayVisit={dayOnly} visitHours={visit}
      multipleHours={visits.size > 1} roomId={roomId} rooms={options}
      selectedRoom={lines.length === 1 ? lines[0].id : undefined} today={today} search={search} onChange={changeSearch}>
      {loading && roomId && <ResultsSkeleton detail />}
      {all && roomId && party && !loading && !noRates && compared[0] &&
        <RateChoices rates={compared[0].rates} nights={nights} cart={cart} search={search} dayDate={dayDate ?? search.arrival} choose={chooseRate} />}
      {!all && result.options && party && currentRoom && !unavailable && <div className="room-choice row">
        {tooShort ? <>
          <div role="status">
            <strong>{currentRoom.minimum}-night minimum</strong>
            <span>Choose a longer stay</span>
          </div>
          <button type="button" className="change-dates" onClick={event => {
            const trigger = event.currentTarget.form?.querySelector<HTMLButtonElement>('.date-range-picker__trigger, .visit-trigger');
            trigger?.focus();
            trigger?.click();
          }}>Change dates</button>
        </> : <>
          <div role="status">
            <strong>{money(currentRoom.stayPrice)}</strong>
            <span>{visit ? 'Day visit' : nights + (nights === 1 ? ' night' : ' nights')} · {currentRoom.available} available</span>
          </div>
          <div className="room-controls">{quantity(currentRoom)}</div>
        </>}
      </div>}
    </StaySearch>
    {dayOnly && (visits.size > 1 || (!visit && visits.size > 0)) && <div className="visit-options">
      <Select aria-label="Visit hours" placeholder="Choose visit hours" value={visit ? visitKey(visit) : null}
        onChange={key => {
          const next = visits.get(String(key));
          if (next) changeSearch({ ...search, visit: next });
        }}>
        <span>Visit hours</span>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover placement="bottom start" className="stay-mode-menu">
          <ListBox>
            {Array.from(visits, ([key, item]) => <ListBox.Item key={key} id={key} textValue={visitLabel(item)}>
              {visitLabel(item)}<ListBox.ItemIndicator />
            </ListBox.Item>)}
          </ListBox>
        </Select.Popover>
      </Select>
    </div>}
    <p className="notice"><strong>Booking preview</strong> · {checkoutEnabled ? 'Use sample guest details. Payments are simulated.' : 'Demo availability and rates. Reservations and payments are closed.'}</p>
    {all && canStay && canVisit && dayDate && <div className="mix-hint">
      {!roomId && <span>Combine overnight stays and day visits in one booking.</span>}
      <SearchDate label="Day visit date" date={dayDate} minimum={today} onChange={date => {
        const value = date.toString();
        if (dayGroup) changeGroup(dayGroup, { ...dayGroup.search, arrival: value, departure: value });
        else setSearch({ ...search, dayDate: value });
      }}>
        Day visit · {tripDate(dayDate)}
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </SearchDate>
    </div>}
    {!all && !roomId && hasStay && canStay && canVisit && <div className="saved-groups">
      <button className="group-action" type="button" onClick={() => switchMode('all')}>
        {timed ? 'Show overnight stays too' : 'Show day visits too'}
      </button>
    </div>}
    {editing && <div className="saved-groups">
      <span>{timed ? 'Count only guests visiting for the day.' : 'Count only guests staying overnight.'}</span>
      {cart.overnight && timed && openGroup('overnight','Review overnight stay')}
      {cart.day && !timed && openGroup('day','Review day visit')}
    </div>}
    {cart[active] && result.options && (current.missing || limited.length > 0) &&
      <div className="saved-groups">
        <span>Some selected spaces are unavailable.</span>
        <button type="button" className="group-action" onClick={() => updateDraft(activeSearch, selection, extras)}>
          Remove unavailable spaces
        </button>
      </div>}
    <div role="status">
      {error && <p className="warning">{error}</p>}
      {loading && <span className="sr-only">Checking availability…</span>}
      {maintenance && <p className="warning" role="status">{maintenance}</p>}
      {all && days.error && <p className="warning">Day visits · {days.error} <button type="button" className="room-action" onClick={days.retry}>Retry</button></p>}
      {primary.error && <p className="warning">{all && 'Overnight stays · '}{primary.error} <a href="/contact">Contact the resort</a> <button className="room-action" onClick={primary.retry}>Retry</button></p>}
      {missingHours && <p className="warning">Those hours are no longer offered. Choose another schedule.</p>}
      {noRates && party && <NoAvailability all day={false} space={!!roomId} started={false} multipleHours={false} />}
      {unavailable && party && <NoAvailability day={timed} space={!!roomId} multipleHours={visits.size > 1} started={!!options[0]?.started}>
        {canStay && canVisit && <Alternative search={search} party={party} roomId={roomId} switchMode={switchMode} />}
      </NoAvailability>}
      {!all && party && capacity > 0 && capacity < party && !unavailable && <p className="warning">
        These dates can accommodate up to {capacity} guests. Try a smaller group or different dates.
      </p>}
      {!all && capacity > 0 && limited.map(room => <p key={room.id} className="warning">
        Only {room.available} available for {room.name} on these dates. Your total reflects this limit.
      </p>)}
    </div>
    {loading && !roomId && <ResultsSkeleton all={all} />}
    {party && !loading && showResults && <div className={all ? 'layout booking-options compare-stays' : 'layout booking-options'}>
      <section>
        <h2>{all ? 'All accommodations' : timed ? 'Day visits' : 'Rooms & villas'}</h2>
        {cards.map(({room, rates}, index) => {
          const { id, name, sleeps, available } = room;
          const href = roomPath('book', id);
          const [title, category] = spaceTitle(name, room.listing?.category);
          const framed = !!room.photos[0];
          return <article key={id} data-room={id}>
            <div className={framed ? 'room-media room-prints' : 'room-media'}>
              <a href={href} aria-label={`View ${name}`} className={framed ? 'arched-window' : undefined}>
                <span className={framed ? 'window-view' : undefined}>
                  {room.photos[0] ? <RoomPhoto src={room.photos[0].card} alt={room.listing?.captions[0] || ''} lazy={index > 0} /> : 'Photo unavailable'}
                </span>
              </a>
              <RoomGallery room={room} prints={framed} />
            </div>
            <div className="details">
              <h3><a href={href}>{category ? <>{title} <em>{category}</em></> : name}</a></h3>
              {room.listing?.description && <p className="room-description">{room.listing.description}</p>}
              {all ? <>
                <p className="room-capacity">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                    <circle cx="9" cy="8" r="3.5" />
                    <path d="M2.5 20v-1a6.5 5 0 0 1 13 0v1M16 5a3.5 3.5 0 0 1 0 6.5M18 15a5 5 0 0 1 3.5 5" />
                  </svg>
                  Up to {sleeps} {sleeps === 1 ? 'guest' : 'guests'}
                </p>
                <RateChoices rates={rates} nights={nights} cart={cart} search={search} dayDate={dayDate ?? search.arrival} choose={chooseRate} />
              </> : <>
                <p className="room-description">{timed ? 'Visit hours' : 'Check-in'} {time(room.start)} {timed ? '–' : '· Checkout'} {time(room.end)}
                  {room.minimum > 1 && ' · ' + room.minimum + ' nights minimum'}</p>
                <p>Up to {sleeps} guests · {available} available</p>
                <div className="row">
                  <span>{available ? <><b>{money(room.stayPrice)}</b> / {timed ? 'visit' : 'stay'}</> : 'Unavailable'}</span>
                  <div className="room-controls">{quantity(room)}</div>
                </div>
              </>}
            </div>
          </article>;
        })}
      </section>
    </div>}
    {primaryGroup && <TripDrawer open={open} setOpen={setOpen} stay={stayGroup} day={dayGroup} primary={primaryGroup}
      today={today} checkoutEnabled={checkoutEnabled} quantity={quantity} change={changeGroup}
      extras={(group, next) => updateDraft(group.search, group.requested, next)}
      clearUnavailable={group => updateDraft(group.search, group.selection, group.extras)}
      remove={group => updateDraft(group.search, {}, {})}
      addGroup={!companion && modes?.[other].length ? openGroup(other, timed ? 'Add an overnight stay' : 'Add a day visit') : undefined}
      proceed={proceed} />}
  </>;

  if (!roomId) return booking;
  return <div className="room-page">
    <div className="room-overview">
      {loading && <RoomSkeleton />}
      {currentRoom && <>
        {currentRoom.photos[0] && <RoomPhoto src={currentRoom.photos[0].gallery} alt={currentRoom.listing?.captions[0] || currentRoom.name} />}
        <RoomGallery room={currentRoom} />
        <section className="room-story">
          <h2>{currentRoom.listing?.heading || 'About your stay'}</h2>
          {currentRoom.listing && <>
            <p>{currentRoom.listing.description}</p>
            {currentRoom.listing.story && <p>{currentRoom.listing.story}</p>}
            {!!currentRoom.listing.features.length && <ul className="room-features">
              {currentRoom.listing.features.map(feature => <li key={feature}>{feature}</li>)}
            </ul>}
          </>}
          {!all && <dl className="room-times">
            <div><dt>{timed ? 'Starts' : 'Check-in'}</dt><dd>{time(currentRoom.start)}</dd></div>
            <div><dt>{timed ? 'Ends' : 'Check-out'}</dt><dd>{time(currentRoom.end)}</dd></div>
            {currentRoom.minimum > 1 && <div><dt>Minimum stay</dt><dd>{currentRoom.minimum} nights</dd></div>}
          </dl>}
        </section>
      </>}
    </div>
    <section className="room-booking">
      <h2>{timed ? 'Plan your visit' : 'Plan your stay'}</h2>
      {currentRoom && <p>Up to {currentRoom.sleeps} guests</p>}
      {booking}
    </section>
    {!all && options.length > 1 && <nav className="other-stays" aria-label="Other stays">
      <h3>Other stays</h3>
      {options.filter(other => other.id !== roomId).map(other => (
        <a key={other.id} className="other-stay" href={roomPath('book', other.id)}>
          {other.photos[0] && <img src={other.photos[0].thumbnail} alt="" loading="lazy"
            onError={event => { event.currentTarget.hidden = true; }} />}
          <span>
            <strong>{other.name}</strong>
            <small>Up to {other.sleeps} {other.sleeps === 1 ? 'guest' : 'guests'} · {nights < other.minimum
              ? other.minimum + ' nights minimum'
              : other.available ? money(other.stayPrice) + ' / stay' : 'Unavailable'}</small>
          </span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none">
            <path d="m7 4 6 6-6 6" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </a>
      ))}
    </nav>}
  </div>;
}
