import QuantityStepper from './QuantityStepper';
import { GuestExtras, guestAction } from './GuestExtras';
import type { Selection as Extras } from '../../../../supabase/functions/_shared/demo/commerce';
import type { Summary } from '../../../../supabase/functions/_shared/demo/requests';
import MayaPreview from './MayaPreview';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Checkout, { resumeCheckout, type Trip } from './Checkout';
import { ResultsSkeleton, RoomSkeleton } from './BookingSkeleton';
import StaySearch from './StaySearch';
import RoomGallery, { RoomPhoto } from './RoomGallery';
import { useAvailability } from './useAvailability';
import { time, money, roomPath } from '../lib/room-details';
import { addDays, validateSearch, manilaToday, quote, type Search, type Selection } from '../lib/booking-preview';

const checkoutEnabled = import.meta.env.DEV && import.meta.env.DEV_CHECKOUT &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

const shortDate = (date: string) => new Date(date).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

function initialStay(today: string): { search: Search; selection: Selection } {
  try {
    const saved = sessionStorage.getItem('guest-stay');
    if (saved) {
      const { search, selection } = JSON.parse(saved);
      if (typeof search.guests === 'string' && !validateSearch(search, today).error &&
        Object.values(selection).every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0))
        return { search, selection };
    }
  } catch {
    // Storage may be disabled or contain an outdated preview.
  }
  return {
    search: { arrival: addDays(today, 1), departure: addDays(today, 3), guests: '2' },
    selection: {},
  };
}

function subscribeToRoute(update: () => void) {
  document.addEventListener('astro:after-swap', update);
  return () => document.removeEventListener('astro:after-swap', update);
}

export default function BookingPreview() {
  const banner = useSyncExternalStore(subscribeToRoute, () => document.getElementById('booking-title'));
  const roomId = banner?.dataset.room;
  const [trip, setTrip] = useState<Trip | null>(() => checkoutEnabled ? resumeCheckout() : null);
  if (trip) return <Checkout trip={trip} close={() => setTrip(null)} />;
  const id = roomId === 'stay' ? new URLSearchParams(location.search).get('room') || 'missing' : roomId;
  return <ChooseStay banner={banner} roomId={id} proceed={setTrip} />;
}

function ChooseStay({ banner, roomId, proceed }: { banner: HTMLElement | null; roomId?: string; proceed(trip: Trip): void }) {
  const today = manilaToday();
  const [initial] = useState(() => initialStay(today));
  const [search, setSearch] = useState(initial.search);
  const [requested, setSelection] = useState(initial.selection);
  const [feedback, setFeedback] = useState('');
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
      (document.getElementById('quote') ?? document.querySelector<HTMLElement>('.room-choice .room-action'))?.focus();
    }
    focusTarget.current = null;
  }, [requested]);

  const { nights = 0, party, error } = validateSearch(search, today);
  const result = useAvailability(search.arrival, search.departure, !error);
  const depositPercent = result.depositPercent ?? 50;
  const options = result.options ?? [];
  const capacity = options.reduce((sum, room) => sum + room.available * room.sleeps, 0);
  const limited = options.filter(room => requested[room.id] > room.available);
  const selection: Selection = Object.fromEntries(options.map(room =>
    [room.id, Math.min(requested[room.id] ?? 0, room.available)]));

  const saved = result.options ? JSON.stringify({ search, selection }) : null;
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
      setSelection(stay.selection);
    }
    window.addEventListener('pageshow', restoreStay);
    return () => window.removeEventListener('pageshow', restoreStay);
  }, []);

  const base = quote(options,selection,depositPercent);
  const {lines,sleeps}=base;
  const [extras,setExtras]=useState<Extras>({});
  const [priced,setPriced]=useState<{key:string;data?:Summary;error?:string}>();
  const input={arrival:search.arrival,departure:search.departure,partySize:party,
    quantities:Object.fromEntries(lines.map(l=>[l.id,l.quantity])),selection:extras};
  const quoteKey=JSON.stringify([input,result.version,base.total]);
  const requestPrice=checkoutEnabled && lines.length>0 && !!party && sleeps>=party;
  useEffect(()=>{
    if (!requestPrice) return;
    let live=true;
    const timer=setTimeout(()=>{
      guestAction<Summary>({action:'price',input}).then(data=>{if(live)setPriced({key:quoteKey,data});})
        .catch(e=>{if(live)setPriced({key:quoteKey,error:e.message});});
    },250);
    return ()=>{live=false;clearTimeout(timer);};
  },[requestPrice,quoteKey]);
  const pricedStay=requestPrice && priced?.key===quoteKey ? priced : undefined;
  const included=lines.reduce((sum,l)=>sum+(l.included ?? l.sleeps)*l.quantity,0);
  const fee=lines.length ? Math.max(0,(party ?? 0)-included)*(result.fee ?? 0)*(nights ?? 0) : 0;
  const total=pricedStay?.data?.total ?? base.total+fee;
  const deposit=pricedStay?.data?.deposit ?? Math.round(total*depositPercent/100);
  const balance=total-deposit;

  const summary = useRef<HTMLElement>(null);
  const [viewingStay, setViewingStay] = useState(false);
  const hasStay = lines.length>0;
  useEffect(() => {
    const card = summary.current;
    if (!card || !hasStay) return;
    const observer = new IntersectionObserver(([entry]) => {
      setViewingStay(entry.isIntersecting);
    }, { rootMargin: '0px 0px -80px' });
    observer.observe(card);
    const resize = new ResizeObserver(() => {
      card.style.setProperty('--quote-height', card.offsetHeight + 'px');
    });
    resize.observe(card);
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, [hasStay, roomId]);

  const roomCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const currentRoom = options.find(room => room.id === roomId);
  const tooShort = currentRoom && nights < currentRoom.minimum;

  useEffect(() => {
    if (banner) document.title = (currentRoom?.name ?? 'Plan your stay') + ' | Fedenia Cove';
  }, [banner, currentRoom?.name]);

  function quantity({ id, name, available }: typeof options[number]) {
    const count = selection[id] ?? 0;
    function change(button: HTMLButtonElement, next: number) {
      if (button === document.activeElement && (!count || !next || next === available)) {
        focusTarget.current = button.closest('.room-controls');
      }
      setSelection({ ...selection, [id]: next });
      setFeedback(next === 0 ? name + ' removed from your stay'
        : name + (next > count ? ' added' : ' updated') + ' · ' + next + ' in your stay');
    }

    if (!count) {
      return <button type="button" className="room-action" disabled={!available} aria-label={available ? `Add to stay, ${name}` : `Sold out, ${name}`}
        onClick={event => change(event.currentTarget, 1)}>
        {available ? 'Add to stay' : 'Sold out'}
      </button>;
    }
    return <QuantityStepper name={name} count={count} limit={available} onChange={change} />;
  }

  const canContinue = !!pricedStay?.data && hasStay;
  function checkoutTrip(): Trip {
    return { ...search, total, deposit, selection:extras, adjustments:pricedStay?.data?.adjustments, version:pricedStay?.data?.version ?? result.version, terms: pricedStay?.data?.terms ?? result.terms, depositPercent,
      thumbnails: Object.fromEntries(lines.map(room => [room.id, room.photos[0]?.thumbnail])),
      lines:lines.map(({ id,name,nightly,start,end,quantity,subtotal,prices }) =>
      ({ id,name,nightly,start,end,quantity,subtotal,prices })) };
  }

  const loading = !error && !result.error && !result.options;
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
    <StaySearch roomId={roomId} rooms={options} selectedRoom={lines.length === 1 ? lines[0].id : undefined} today={today} search={search} onChange={next => {
      setFeedback('');
      setSearch(next);
    }}>
      {loading && roomId && <ResultsSkeleton detail />}
      {result.options && party && currentRoom && <div className="room-choice row">
        {tooShort || !currentRoom.available ? <>
          <div role="status">
            <strong>{tooShort ? `${currentRoom.minimum}-night minimum` : 'Unavailable'}</strong>
            <span>{tooShort ? 'Choose a longer stay' : 'For the selected dates'}</span>
          </div>
          <button type="button" className="change-dates" onClick={event => {
            const trigger = event.currentTarget.form?.querySelector<HTMLButtonElement>('.date-range-picker__trigger');
            trigger?.focus();
            trigger?.click();
          }}>Change dates</button>
        </> : <>
          <div role="status">
            <strong>{money(currentRoom.stayPrice)}</strong>
            <span>{nights} {nights === 1 ? 'night' : 'nights'} · {currentRoom.available} available</span>
          </div>
          <div className="room-controls">{quantity(currentRoom)}</div>
        </>}
      </div>}
    </StaySearch>
    <p className="notice"><strong>Booking preview</strong> · {checkoutEnabled ? 'Use sample guest details. Payments are simulated.' : 'Demo availability and rates. Reservations and payments are closed.'}</p>
    <div role="status">
      {error && <p className="warning">{error}</p>}
      {loading && <span className="sr-only">Checking availability…</span>}
      {result.maintenance && <p className="warning" role="status">{result.maintenance}</p>}
      {result.error && <p className="warning">{result.error} <a href="/#contact">Contact the resort</a> <button className="room-action" onClick={result.retry}>Retry</button></p>}
      {result.options && party && capacity < party && <p className="warning">{capacity
        ? 'These dates can accommodate up to ' + capacity + ' guests. Try a smaller group or different dates.'
        : 'No stays available for these dates. Try different dates.'}</p>}
      {roomId && result.options && !currentRoom && <p>This space is unavailable. <a href="/book/">View other stays</a></p>}
      {limited.map(room => <p key={room.id} className="warning">
        Only {room.available} available for {room.name} on these dates. Your total reflects this limit.
      </p>)}
    </div>
    {loading && !roomId && <ResultsSkeleton />}
    {result.options && party && (!roomId || currentRoom) && <div className="layout">
      {!currentRoom && <section>
        <h2>Rooms &amp; villas</h2>
        {options.map((room, index) => {
          const { id, name, sleeps, available } = room;
          const href = roomPath('book', id);
          return <article key={id}>
            <div className="room-media">
              <a href={href} aria-label={`View ${name}`}>
                {room.photos[0] ? <RoomPhoto src={room.photos[0].card} alt={room.listing?.captions[0] || ''} lazy={index > 0} /> : <span>Photo unavailable</span>}
              </a>
              <RoomGallery room={room} />
            </div>
            <div className="details">
              <h3><a href={href}>{name}</a></h3>
              {room.listing?.description && <p className="room-description">{room.listing.description}</p>}
              <p className="room-description">Check-in {time(room.start)} · Checkout {time(room.end)}
                {room.minimum > 1 && ' · ' + room.minimum + ' nights minimum'}</p>
              <p>Up to {sleeps} guests · {available} available</p>
              <div className="row">
                <span>{available ? <><b>{money(room.stayPrice)}</b> / stay</> : 'Unavailable'}</span>
                <div className="room-controls">{quantity(room)}</div>
              </div>
            </div>
          </article>;
        })}
      </section>}
      {(!roomId || hasStay) && <aside ref={summary} id="quote" tabIndex={-1} aria-label="Your stay">
        <div className="folio-cover">
          <h2>Your stay</h2>
          <p>{party} {party === 1 ? 'guest' : 'guests'}{roomCount > 0 && ` · ${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}`}</p>
        </div>
        <div className="stay-dates">
          <p>Check-in<strong>{shortDate(search.arrival)}</strong></p>
          <p className="night-stamp"><span>{nights}</span> {nights === 1 ? 'night' : 'nights'}</p>
          <p>Check-out<strong>{shortDate(search.departure)}</strong></p>
        </div>
        <div className="lines">
          {!lines.length && <p>Select rooms or villas to see your quote.</p>}
          {lines.map(line => (
            <div className="stay-item" key={line.id}>
              <a href={roomPath('book', line.id)}>
                {line.photos[0] && <img key={line.photos[0].thumbnail} loading="lazy" src={line.photos[0].thumbnail} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
                <span>{line.name}{line.prices?.map(night => <small key={night.date}>{shortDate(night.date)} · {money(night.price)}{night.percent !== 0 && ' (' + (night.percent > 0 ? '+' : '') + night.percent + '%)'}</small>)}</span>
              </a>
              <div className="row">
                <div className="room-controls">{quantity(options.find(room => room.id === line.id)!)}</div>
                <strong>{money(line.subtotal)}</strong>
              </div>
            </div>
          ))}
          {!!sleeps && <p className={sleeps < party ? 'capacity warning' : 'capacity'}>
            Sleeps up to {sleeps} guests{sleeps < party && ' · Add more rooms for your group.'}
          </p>}
        </div>
        {checkoutEnabled && hasStay && <GuestExtras addons={result.addons ?? []} rooms={lines.map(l=>l.id)} value={extras} set={setExtras}/>}
        <div className="folio-slip">
          {requestPrice && !pricedStay && <p role="status">Checking price…</p>}
          {pricedStay?.error && <p className="warning" role="alert">{pricedStay.error}</p>}
          {pricedStay?.data?.adjustments?.map((a,i)=><p className="row" key={i}>{a.label}<b>{money(a.total)}</b></p>)}
          {!pricedStay?.data && !!fee && <p className="row">Extra guests <b>{money(fee)}</b></p>}
          <p className="row total" aria-live="polite" aria-atomic="true">Stay total <span>{money(total)}</span></p>
          <p className="row">Deposit due now ({depositPercent}%) <b>{money(deposit)}</b></p>
          <p className="row">Balance on arrival <span>{money(balance)}</span></p>
          {result.terms && <p>{pricedStay?.data?.terms ?? result.terms}</p>}
          {checkoutEnabled && <button type="button" className="checkout-primary" disabled={!canContinue}
            onClick={() => proceed(checkoutTrip())}>Continue to booking <span aria-hidden="true">→</span></button>}
          {checkoutEnabled && canContinue && <MayaPreview trip={checkoutTrip()} amount={deposit} />}
        </div>
      </aside>}
      {hasStay && !viewingStay && (checkoutEnabled && canContinue
        ? <button type="button" className="mobile-total row" onClick={() => proceed(checkoutTrip())}>Continue to booking <b>{money(total)} →</b></button>
        : <a className="mobile-total row" href="#quote">
          {sleeps < party ? `Sleeps ${sleeps} of ${party}` : 'View stay'} <b>{money(total)}</b>
        </a>)}
    </div>}
  </>;

  if (!roomId) return booking;
  return <div className="room-page">
    <div className="room-overview">
      {loading && <RoomSkeleton />}
      {currentRoom && <>
        {currentRoom.photos[0] && <RoomPhoto src={currentRoom.photos[0].gallery} alt={currentRoom.listing?.captions[0] || currentRoom.name} />}
        <RoomGallery room={currentRoom} />
        <section className="room-story">
          {currentRoom.listing?.category && <p className="room-category">{currentRoom.listing.category}</p>}
          <h2>{currentRoom.listing?.heading || 'About your stay'}</h2>
          {currentRoom.listing && <>
            <p>{currentRoom.listing.description}</p>
            {currentRoom.listing.story && <p>{currentRoom.listing.story}</p>}
            {!!currentRoom.listing.features.length && <ul className="room-features">
              {currentRoom.listing.features.map(feature => <li key={feature}>{feature}</li>)}
            </ul>}
          </>}
          <dl className="room-times">
            <div><dt>Check-in</dt><dd>{time(currentRoom.start)}</dd></div>
            <div><dt>Check-out</dt><dd>{time(currentRoom.end)}</dd></div>
            {currentRoom.minimum > 1 && <div><dt>Minimum stay</dt><dd>{currentRoom.minimum} nights</dd></div>}
          </dl>
        </section>
      </>}
    </div>
    <section className="room-booking">
      <h2>Plan your stay</h2>
      {currentRoom && <p>Up to {currentRoom.sleeps} guests</p>}
      {booking}
    </section>
    {options.length > 1 && <nav className="other-stays" aria-label="Other stays">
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
