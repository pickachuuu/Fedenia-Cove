import { publicAddons } from '../_shared/demo/requests.ts';
import { guestPhotoUrls } from '../_shared/demo/photo-cache.ts';
import { listedId, listingFor, listingPhotos } from '../_shared/demo/guest-catalog.ts';
import { begins, localMinute, type Rate, type Schedule, addDays, categoriesFor, categoryId, bookingRestriction, defaultTerms, termsText, type ResortPolicy, availableUnits, nights, quoteStay, ratesFor, readDate, type AccommodationType, type Reservation } from '../_shared/demo/preview-data.ts';

export function searchDates(params: URLSearchParams, today: string) {
  const arrival = params.get('arrival'), departure = params.get('departure');
  if (params.size !== 2 || !arrival || !departure || !readDate(arrival) || !readDate(departure)
    || arrival < today || departure < arrival) return;
  return { arrival, departure };
}

type Snapshot = { policy?: ResortPolicy; rooms: AccommodationType[]; reservations: Reservation[] };

export function calendarQuery(params: URLSearchParams) {
  const month = params.get('month'), room = params.get('room');
  const day = params.get('mode') === 'day';
  if (!room || !month || !readDate(month + '-01') || month >= '9999-12') return;
  if (params.size === 2) return { month, room };
  const arrival = params.get('arrival');
  if (params.size === 3 && arrival && readDate(arrival)) return { month, room, arrival };
  if (!day) return;
  if (params.size === 3) return { month, room, day };
  const start = params.get('start'), end = params.get('end');
  if (params.size === 5 && start && end && /^\d{1,4}$/.test(start) && /^\d{1,4}$/.test(end)
    && +start < +end && +end < 1440) return { month, room, day, start: +start, end: +end };
}

function activeBookings(snapshot: Snapshot, now: number) {
  return snapshot.reservations.filter(r =>
    !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= now));
}

// With an arrival, report unavailable checkout dates for the entire stay. Unit assignments and inventory counts stay private.
export function unavailableArrivals(snapshot: Snapshot, query: {month: string; room: string; arrival?: string; day?: boolean; start?: number; end?: number}, now = Date.now()) {
  const candidates = snapshot.rooms.flatMap(room => {
    const id = listedId(room);
    if (!id || (query.room !== 'any' && id !== query.room)) return [];
    const rate = ratesFor(room).find(r => r.kind === (query.day ? 'day' : 'overnight'));
    if (!rate || !('start' in rate)) return [];
    const schedule = { kind: rate.kind, start: rate.start, end: rate.end };
    if (query.day && query.start !== undefined && query.end !== undefined) {
      if (query.start !== rate.start || query.end !== rate.end) return [];
    }
    return [{ room, schedule }];
  });
  if (!candidates.length && query.room !== 'any') return;
  const terms = snapshot.policy?.terms ?? defaultTerms;
  const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const bookings = activeBookings(snapshot, now);
  const unavailable: string[] = [];
  for (let date = query.month + '-01'; date.startsWith(query.month); date = addDays(date, 1)) {
    if (date < today || (query.arrival && date <= query.arrival)) continue;
    const arrival = query.arrival ?? date;
    const open = candidates.some(({ room, schedule }) => {
      const departure = query.arrival ? date : query.day ? arrival : addDays(arrival, room.minimumNights ?? 1);
      const stay = { arrival, departure, schedule };
      return (!query.day || begins(stay) > localMinute(now)) && !bookingRestriction(stay, terms, today)
        && availableForStay(room, stay, bookings) > 0;
    });
    if (!open) unavailable.push(date);
  }
  return unavailable;
}

type Search = { arrival: string; departure: string };

function availableForStay(room: AccommodationType, stay: Search & { schedule: Schedule }, bookings: Reservation[]) {
  if (stay.schedule.kind === 'overnight' && nights(stay) < (room.minimumNights ?? 1)) return 0;
  return availableUnits(room, stay, bookings);
}

function scheduleFor(rate: Rate, dates: Search): Schedule | undefined {
  if (dates.arrival !== dates.departure) {
    if (rate.kind === 'overnight') return { kind: rate.kind, start: rate.start, end: rate.end };
    return;
  }
  if (rate.kind === 'day') return { kind: rate.kind, start: rate.start, end: rate.end };
}

export function guestAvailability(snapshot: Snapshot, dates: Search,
  origin: string, now = Date.now()) {
  const terms = snapshot.policy?.terms ?? defaultTerms;
  const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const restriction = bookingRestriction(dates, terms, today);
  const bookings = activeBookings(snapshot, now);
  const modes = { day: [] as string[], overnight: [] as string[] };
  const entries = (snapshot.rooms ?? []).flatMap(room => {
    const slug = listedId(room);
    if (!slug) return [];
    return ratesFor(room).flatMap(rate => {
      if (rate.kind === 'day' || rate.kind === 'overnight') modes[rate.kind].push(slug);
      const schedule = scheduleFor(rate, dates);
      if (!schedule) return [];
      const { start, end } = schedule;
      const stay = { arrival: dates.arrival, departure: dates.departure, schedule };
      const timed = schedule.kind !== 'overnight';
      const minimum = timed ? 0 : room.minimumNights ?? 1;
      const available = restriction || (timed && begins(stay) <= localMinute(now)) ? 0 : availableForStay(room, stay, bookings);
      const quote = available ? quoteStay(stay, 1, { [room.id]: 1 }, bookings, undefined, undefined, [room], snapshot.policy, today) : null;
      if (quote && 'error' in quote) throw Error('Rate unavailable');
      const ids = listingPhotos(room).filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
      const content = listingFor(room);
      const category = content.typeLabel || categoriesFor(snapshot.policy).find(c => c.id === categoryId(room))?.name || 'Accommodation';
      const listing = { category, description: content.description, heading: content.heading, story: content.story,
        features: content.features, captions: ids.map(id => content.captions[id] ?? '') };
      return [{ ids, fields: { listing, id: slug, name: room.name, sleeps: room.occupancy, nightly: rate.price, ...(timed ? { visit: schedule, started: begins(stay) <= localMinute(now) } : {}),
        available, minimum, start, end, included:Math.min(snapshot.policy?.catalog?.included[room.id] ?? room.occupancy,room.occupancy), prices: quote?.charges?.map(({ date, price, percent, hours }) => ({ date, price: price * hours, percent })),
        stayPrice: quote?.charges?.reduce((sum,line)=>sum+line.price*line.hours,0) ?? 0 } }];
    });
  });
  return { modes, fee:snapshot.policy?.catalog?.fee ?? 0, addons:publicAddons(snapshot.policy, snapshot.rooms ?? []), restriction, version: terms.version, depositPercent: terms.depositPercent, terms: termsText(terms, false, dates.arrival === dates.departure), options: entries.map(({ ids, fields }) => ({
    ...fields, photos: ids.map(id => guestPhotoUrls(origin, id)),
  })) };
}
