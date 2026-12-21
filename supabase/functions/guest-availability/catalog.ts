import { publicAddons } from '../_shared/demo/requests.ts';
import { guestPhotoUrls } from '../_shared/demo/photo-cache.ts';
import { listedId, listingFor } from '../_shared/demo/guest-catalog.ts';
import { categoriesFor, categoryId, bookingRestriction, defaultTerms, termsText, type ResortPolicy, availableUnits, nights, quoteStay, ratesFor, readDate, type AccommodationType, type Reservation } from '../_shared/demo/preview-data.ts';

export function searchDates(params: URLSearchParams, today: string) {
  const arrival = params.get('arrival'), departure = params.get('departure');
  if (params.size !== 2 || !arrival || !departure || !readDate(arrival) || !readDate(departure)
    || arrival < today || departure <= arrival) return;
  return { arrival, departure };
}

type Snapshot = { policy?: ResortPolicy; rooms: AccommodationType[]; reservations: Reservation[] };

export function guestAvailability(snapshot: Snapshot, dates: { arrival: string; departure: string },
  origin: string, now = Date.now()) {
  const terms = snapshot.policy?.terms ?? defaultTerms;
  const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const restriction = bookingRestriction(dates, terms, today);
  const bookings = snapshot.reservations.filter(r =>
    !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= now));
  const entries = (snapshot.rooms ?? []).flatMap(room => {
    const slug = listedId(room);
    const rate = ratesFor(room).find(r => r.kind === 'overnight');
    if (!slug || room.facility || rate?.kind !== 'overnight' || !room.physical) return [];
    const { start, end, price } = rate;
    const stay = { ...dates, schedule: { kind: 'overnight' as const, start, end } };
    const minimum = room.minimumNights ?? 1;
    const available = restriction || nights(stay) < minimum ? 0 : availableUnits(room, stay, bookings);
    const quote = available ? quoteStay(stay, 1, { [room.id]: 1 }, bookings, undefined, undefined, [room], snapshot.policy, today) : null;
    if (quote && 'error' in quote) throw Error('Rate unavailable');
    const ids = (room.photoIds ?? []).filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
    const content = listingFor(room);
    const category = content.typeLabel || categoriesFor(snapshot.policy).find(c => c.id === categoryId(room))?.name || 'Accommodation';
    const listing = { category, description: content.description, heading: content.heading, story: content.story,
      features: content.features, captions: ids.map(id => content.captions[id] ?? '') };
    return [{ ids, fields: { listing, id: slug, name: room.name, sleeps: room.occupancy, nightly: price,
      available, minimum, start, end, included:Math.min(snapshot.policy?.catalog?.included[room.id] ?? room.occupancy,room.occupancy), prices: quote?.charges?.map(({ date, price, percent }) => ({ date, price, percent })),
      stayPrice: quote?.charges?.reduce((sum,line)=>sum+line.price,0) ?? 0 } }];
  });
  return { fee:snapshot.policy?.catalog?.fee ?? 0, addons:publicAddons(snapshot.policy, snapshot.rooms ?? []), restriction, version: terms.version, depositPercent: terms.depositPercent, terms: termsText(terms), options: entries.map(({ ids, fields }) => ({
    ...fields, photos: ids.map(id => guestPhotoUrls(origin, id)),
  })) };
}
