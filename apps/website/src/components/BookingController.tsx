import { navigate } from 'astro:transitions/client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { hosted } from '../lib/checkout-api';
import { manilaToday, validateSearch, type Search } from '../lib/booking-preview';
import type { Space } from '../lib/spaces';
import Checkout, { resumeCheckout, type CheckoutDraft, type Trip } from './Checkout';
import { useBookingQuote, type Cart, type Draft } from './useBookingQuote';
import { useAvailability } from './useAvailability';
import BookingModal from './BookingModal';
import TripDrawer from './TripDrawer';
import QuantityStepper from './QuantityStepper';
import '../styles/booking-panel.css';

const checkoutEnabled = hosted || !!(!import.meta.env.SSR && import.meta.env.DEV && import.meta.env.DEV_CHECKOUT &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));

function restoreCart(): Cart {
  const cart: Cart = {};
  try {
    const saved = JSON.parse(sessionStorage.getItem('guest-stay') ?? 'null');
    for (const key of ['overnight', 'day'] as const) {
      const group: Draft = saved?.cart?.[key];
      if (!group?.search || !group.selection || validateSearch(group.search, manilaToday()).error) continue;
      const counts = Object.values(group.selection);
      if ((group.search.arrival === group.search.departure) === (key === 'day') &&
          counts.some(n => n > 0) && counts.every(n => Number.isSafeInteger(n) && n >= 0)) cart[key] = group;
    }
  } catch { /* Storage may be disabled. */ }
  return cart;
}

function useGroup(group: Draft | undefined, today: string, overnight?: Draft) {
  const search = group?.search ?? { arrival: '', departure: '', guests: '1' };
  const result = useAvailability(search.arrival, search.departure, !!group);
  const quote = useBookingQuote(search, group, result, today, checkoutEnabled, overnight);
  return group && quote;
}

function subscribe(update: () => void) {
  document.addEventListener('astro:after-swap', update);
  return () => document.removeEventListener('astro:after-swap', update);
}

type Choice = { space: Space; mode: keyof Cart; link: HTMLAnchorElement };
type BookingLink = HTMLAnchorElement & { bookingSpace?: Space };

export default function BookingController() {
  const main = useSyncExternalStore(subscribe, () => document.querySelector('main'), () => null);
  return main && <BookingFlow main={main} />;
}

function BookingFlow({ main }: { main: HTMLElement }) {
  const checkout = /^\/book(\/|$)/.test(location.pathname);
  const returned = new URLSearchParams(location.search).has('payment');
  const [cart, setCart] = useState(restoreCart);
  const [choice, setChoice] = useState<Choice>();
  const [open, setOpen] = useState(false);
  const [trip, setTrip] = useState<Trip | null>(() => checkout && checkoutEnabled ? resumeCheckout() : null);
  const [draft, setDraft] = useState<CheckoutDraft>();
  const today = manilaToday();
  const recovering = !checkout && checkoutEnabled && !!resumeCheckout();
  const browse = !checkout && !recovering;
  const stay = useGroup(browse ? cart.overnight : undefined, today);
  const day = useGroup(browse ? cart.day : undefined, today, cart.overnight);
  const primary = stay ?? day;

  function save(next: Cart) {
    setCart(next);
    const search = next.overnight?.search ?? next.day?.search;
    try {
      if (search) sessionStorage.setItem('guest-stay', JSON.stringify({ search, cart: next }));
      else sessionStorage.removeItem('guest-stay');
    } catch { /* Keep the in-memory cart during client navigation. */ }
    if (!search) { setOpen(false); setDraft(undefined); }
  }

  useEffect(() => {
    if (checkout) {
      const pending = checkoutEnabled && resumeCheckout();
      if (pending) { setTrip(pending); return; }
      if (returned || trip) return;
      // Old shared booking links still open the room picker. Never forward
      // provider return parameters to the public catalog.
      const url = new URL(location.href);
      url.pathname = url.pathname.replace(/^\/book/, '/accommodation');
      if (url.pathname.replace(/\/$/, '') !== '/accommodation') url.searchParams.set('book', '1');
      else if (url.searchParams.has('checkout')) url.searchParams.set('review', '1');
      url.searchParams.delete('checkout');
      location.replace(url);
      return;
    }
    setTrip(null);
    setChoice(undefined);
    const url = new URL(location.href);
    setOpen(url.searchParams.has('review'));
    function choose(link: BookingLink) {
      const space = link.bookingSpace;
      if (!space || recovering) return false;
      const day = new URL(link.href).searchParams.get('mode') === 'day';
      setOpen(false);
      setChoice({ space, link, mode: !space.overnight || (day && space.dayUse) ? 'day' : 'overnight' });
      return true;
    }
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest<BookingLink>('a[data-book]');
      if (link && choose(link)) event.preventDefault();
    }
    document.addEventListener('click', click, true);
    const observer = new MutationObserver(autoOpen);
    function autoOpen() {
      const link = main.querySelector<BookingLink>('.room-tour:not([hidden]) a[data-book]');
      if (link && choose(link)) observer.disconnect();
    }
    if (url.searchParams.has('book')) {
      observer.observe(main, { subtree: true, attributes: true, attributeFilter: ['data-book', 'hidden'] });
      autoOpen();
    }
    if (url.searchParams.has('book') || url.searchParams.has('review')) {
      url.searchParams.delete('book');
      url.searchParams.delete('review');
      history.replaceState(history.state, '', url);
    }
    return () => {
      observer.disconnect();
      document.removeEventListener('click', click, true);
    };
  }, [main]);

  if (checkout) {
    if (trip) return <Checkout trip={trip} draft={draft} close={next => {
      setDraft(next);
      if (!next) save({});
      void navigate(next ? '/accommodation/?review=1' : '/accommodation/', { history: 'replace' });
    }} />;
    if (returned) return <div className="layout checkout"><section><h2>Check your booking</h2>
      <p>This tab has no private checkout session. Check your booking email or contact the resort before paying again.</p>
      <a className="checkout-primary" href="/manage-booking/">Find my booking</a>
    </section></div>;
    return null;
  }

  if (recovering) return <a className="trip-toggle" href="/book/">View booking</a>;

  function update(group: NonNullable<typeof primary>, changes: Partial<Draft> | null) {
    const key = group === stay ? 'overnight' : 'day';
    const next = changes && { ...cart[key]!, ...changes };
    save({ ...cart, [key]: next && Object.values(next.selection).some(Boolean) ? next : undefined });
  }
  return <>
    {choice && <BookingModal space={choice.space} initialMode={choice.mode} cart={cart} checkoutEnabled={checkoutEnabled}
      close={() => {
        setChoice(undefined);
        requestAnimationFrame(() => choice.link.focus({ preventScroll: true }));
      }}
      submit={(mode, group) => {
        save({ ...cart, [mode]: group });
        setChoice(undefined);
        setOpen(true);
      }} />}
    {primary && <TripDrawer open={open} setOpen={next => {
      setOpen(next);
      if (!next) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.trip-toggle')?.focus());
    }} stay={stay} day={day} primary={primary}
      today={today} checkoutEnabled={checkoutEnabled}
      change={(group, search: Search) => update(group, { search })}
      quantity={(room, group) => <QuantityStepper name={room.name} count={group.requested[room.id]} limit={room.available}
        onChange={(_, count) => update(group, { selection: { ...group.requested, [room.id]: count } })} />}
      extras={(group, extras) => update(group, { extras })}
      clearUnavailable={group => update(group, { selection: group.selection })}
      remove={group => update(group, null)}
      addGroup={<button className="group-action" type="button" onClick={() => {
        setOpen(false);
        if (!main.querySelector('#filters')) void navigate('/accommodation/');
      }}>Add another accommodation</button>}
      proceed={next => {
        setOpen(false);
        setTrip(resumeCheckout() ?? next);
        void navigate('/book/?checkout=1');
      }} />}
  </>;
}
