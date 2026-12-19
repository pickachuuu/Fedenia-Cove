import { guestPhotoUrls } from '../_shared/demo/photo-cache.ts';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { availableUnits, nights, quoteStay, ratesFor, readDate, type AccommodationType, type Reservation } from '../_shared/demo/preview-data.ts';

export function searchDates(params: URLSearchParams, today: string) {
  const arrival = params.get('arrival'), departure = params.get('departure');
  if (params.size !== 2 || !arrival || !departure || !readDate(arrival) || !readDate(departure)
    || arrival < today || departure <= arrival) return;
  return { arrival, departure };
}

type Snapshot = { rooms: AccommodationType[]; reservations: Reservation[] };

export function guestAvailability(snapshot: Snapshot, dates: { arrival: string; departure: string },
  origin: string, now = Date.now()) {
  const bookings = snapshot.reservations.filter(r =>
    !(r.status === 'pending' && r.holdUntil && Date.parse(r.holdUntil) <= now));
  const entries = (snapshot.rooms ?? []).flatMap(room => {
    const slug = guestCatalog.get(room.id);
    const rate = ratesFor(room).find(r => r.kind === 'overnight');
    if (!slug || room.facility || rate?.kind !== 'overnight' || !room.physical) return [];
    const { start, end, price } = rate;
    const stay = { ...dates, schedule: { kind: 'overnight' as const, start, end } };
    const minimum = room.minimumNights ?? 1;
    const available = nights(stay) < minimum ? 0 : availableUnits(room, stay, bookings);
    const quote = available ? quoteStay(stay, 1, { [room.id]: 1 }, bookings, undefined, undefined, [room]) : null;
    if (quote && 'error' in quote) throw Error('Rate unavailable');
    const ids = (room.photoIds ?? []).filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
    return [{ ids, fields: { id: slug, name: room.name, sleeps: room.occupancy, nightly: price,
      available, minimum, start, end, stayPrice: quote?.total ?? 0 } }];
  });
  return { options: entries.map(({ ids, fields }) => ({
    ...fields, photos: ids.map(id => guestPhotoUrls(origin, id)),
  })) };
}
