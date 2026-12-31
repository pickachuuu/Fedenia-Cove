import { useEffect, useState } from 'react';
import type { Selection as Extras } from '../../../../supabase/functions/_shared/demo/commerce';
import type { Summary } from '../../../../supabase/functions/_shared/demo/requests';
import { quote, validateSearch, visitOptions, type Search, type Selection, type Visit } from '../lib/booking-preview';
import type { Trip } from './Checkout';
import { guestAction } from './GuestExtras';
import type { useAvailability } from './useAvailability';

export type Draft = { search: Search; selection: Selection; extras: Extras };
export type Cart = { overnight?: Draft; day?: Draft };

export function useBookingQuote(search: Search, draft: Draft | undefined, result: ReturnType<typeof useAvailability>,
  today: string, checkoutEnabled: boolean, stay?: Draft) {
  const { nights = 0, party, error } = validateSearch(search, today);
  const requested = draft?.selection ?? {};
  const extras = draft?.extras ?? {};
  const depositPercent = result.depositPercent ?? 50;
  const offers = result.options ?? [];
  const { visits, visit, options } = search.arrival === search.departure ? visitOptions(offers, search.visit)
    : { visits: new Map<string, Visit>(), visit: undefined, options: offers };
  const limited = options.filter(room => requested[room.id] > room.available);
  const minimum = Math.max(0, ...options.filter(room => requested[room.id]).map(room => room.minimum));
  const tooShort = search.arrival !== search.departure && nights < minimum;
  const missing = Object.keys(requested).some(id => requested[id] && !options.some(room => room.id === id));
  const selection: Selection = Object.fromEntries(options.map(room =>
    [room.id, Math.min(requested[room.id] ?? 0, room.available)]));
  const base = quote(options, selection, depositPercent);
  const { lines, sleeps } = base;
  const [attempt, setAttempt] = useState(0);
  const [priced, setPriced] = useState<{ key: string; data?: Summary; error?: string }>();
  const input = { visit, arrival: search.arrival, departure: search.departure, partySize: party,
    quantities: Object.fromEntries(lines.map(l => [l.id,l.quantity])), selection: extras };
  const overnight = stay && visit ? {
    arrival:stay.search.arrival, departure:stay.search.departure, partySize:Number(stay.search.guests),
    quantities:Object.fromEntries(Object.entries(stay.selection).filter(([,count]) => count > 0)), selection:stay.extras,
  } : undefined;
  const key = JSON.stringify([input, overnight, result.version, base.total, attempt]);
  const requestPrice = checkoutEnabled && lines.length > 0 && !!party && sleeps >= party &&
    !error && !tooShort && !result.maintenance && !missing && !limited.length;
  useEffect(() => {
    if (!requestPrice) return;
    let live = true;
    const timer = setTimeout(() => {
      guestAction<Summary>({action:'price', input, overnight}).then(data => { if (live) setPriced({key,data}); })
        .catch(e => { if (live) setPriced({key,error:e.message}); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [requestPrice, key]);
  const pricedStay = requestPrice && priced?.key === key ? priced : undefined;
  const included = lines.reduce((sum,l) => sum + (l.included ?? l.sleeps) * l.quantity, 0);
  const fee = lines.length ? Math.max(0,(party ?? 0)-included)*(result.fee ?? 0)*Math.max(1,nights) : 0;
  const total = pricedStay?.data?.total ?? base.total + fee;
  const deposit = pricedStay?.data?.deposit ?? (total ? Math.max(1, Math.round(total*depositPercent/100)) : 0);
  const problem = error || result.error || result.maintenance ||
    (tooShort ? 'Choose at least ' + minimum + ' nights.' : undefined) ||
    (result.options && limited.length ? limited.map(room =>
      room.available ? 'Only ' + room.available + ' available for ' + room.name + '.' : room.name + ' is sold out on these dates.'
    ).join(' ') : undefined) ||
    (result.options && missing ? 'A selected space is unavailable. Try another date or remove it.' : undefined) ||
    (lines.length && party && sleeps < party ? 'Add more space for your group.' : undefined) || pricedStay?.error;

  const trip: Trip = { ...search, visit, total, deposit, selection:extras, adjustments:pricedStay?.data?.adjustments,
    version:pricedStay?.data?.version ?? result.version, terms: pricedStay?.data?.terms ?? result.terms, depositPercent,
    thumbnails: Object.fromEntries(lines.map(room => [room.id, room.photos[0]?.thumbnail])),
    lines:lines.map(({ id,name,nightly,start,end,quantity,subtotal,prices }) =>
      ({ id,name,nightly,start,end,quantity,subtotal,prices })) };
  return { search, requested, visits, visit, options, selection, limited, missing, lines,
    loading: !error && !result.options && !result.error && !result.maintenance,
    addons: result.addons ?? [], sleeps, fee, trip, extras, problem,
    retry: result.error ? result.retry : pricedStay?.error ? () => setAttempt(n => n + 1) : undefined,
    ready: !!pricedStay?.data, checking: requestPrice && !pricedStay };
}
