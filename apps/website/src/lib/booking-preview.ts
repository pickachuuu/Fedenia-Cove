export type NightPrice = { date: string; price: number; percent: number };
export type Photo = { card: string; thumbnail: string; gallery: string };
export type Listing = { category: string; description: string; heading: string; story: string; features: string[]; captions: string[] };
export type Visit = { kind: 'day' | 'fixed' | 'hourly'; start: number; end: number };
export type Room = {
  visit?: Visit;
  started?: boolean;
  listing?: Listing;
  included?:number; prices?: NightPrice[]; id: string; name: string; photos: Photo[]; nightly: number; sleeps: number;
  start: number; end: number; minimum: number; available: number; stayPrice: number;
};

export type BookingMode = 'all' | 'overnight' | 'day';
export type Search = { all?: boolean; dayDate?: string; arrival: string; departure: string; guests: string; stayNights?: number; visit?: Visit };
export type Selection = Record<string, number>;

export function manilaToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format(new Date());
}

const day = 86_400_000;
export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
}

export function validateSearch({ arrival, departure, guests }: Search, today: string) {
  if (!validDate(arrival) || !validDate(departure)) return { error: 'Choose valid arrival and departure dates.' };
  if (arrival < today) return { error: 'Choose an arrival date today or later in the Philippines.' };
  if (departure < arrival) return { error: 'Departure cannot be before arrival.' };
  const party = Number(guests);
  if (!Number.isSafeInteger(party) || party < 1) return { error: 'Enter a whole number of guests, at least one.' };

  const nights = (Date.parse(departure) - Date.parse(arrival)) / day;
  return { nights, party };
}

export const visitKey = ({ kind, start, end }: Visit) => [kind, start, end].join(':');

// Each day visit uses one published window, independently of the overnight rooms.
export function visitOptions(offers: Room[], selected?: Visit, roomId?: string) {
  const candidates = offers.filter(room => !roomId || room.id === roomId);
  const visits = new Map<string, Visit>();
  for (const { visit } of candidates) {
    if (visit) visits.set(visitKey(visit), visit);
  }
  const visit = selected ? visits.get(visitKey(selected))
    : candidates.find(room => room.available)?.visit ?? candidates[0]?.visit;
  const options = visit ? offers.filter(room => room.visit && visitKey(room.visit) === visitKey(visit)) : [];
  return { visits, visit, options };
}

export function quote(options: Room[], selection: Selection, depositPercent = 50) {
  const lines = options.filter(room => selection[room.id]).map(room => ({
    ...room, quantity: selection[room.id], subtotal: selection[room.id] * room.stayPrice,
  }));
  const sleeps = lines.reduce((sum, line) => sum + line.quantity * line.sleeps, 0);
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const deposit = total ? Math.max(1, Math.round(total * depositPercent / 100)) : 0;
  return { lines, sleeps, total, deposit, balance: total - deposit };
}

export function changeMode(search: Search, dayVisit: boolean): Search {
  const { arrival, departure, guests } = search;
  const nights = (Date.parse(departure) - Date.parse(arrival)) / day;
  const stayNights = nights > 0 ? nights : search.stayNights ?? 1;
  return { arrival, departure: dayVisit ? arrival : addDays(arrival, stayNights), guests, stayNights };
}

// A group must fit within one published session. Units from different
// visit windows cannot be combined to satisfy a single reservation.
export function availableAlternative(rooms: Room[], guests: number, roomId?: string) {
  const capacity = new Map<string, number>();
  for (const room of rooms) {
    if (roomId && room.id !== roomId) continue;
    const key = room.visit ? visitKey(room.visit) : 'overnight';
    const total = (capacity.get(key) ?? 0) + room.available * room.sleeps;
    if (total >= guests) return room;
    capacity.set(key, total);
  }
}

export function groupOffers(overnight: Room[], dayVisits: Room[]) {
  const groups = new Map<string, { room: Room; rates: Room[] }>();
  for (const room of [...overnight, ...dayVisits]) {
    const group = groups.get(room.id);
    if (group) group.rates.push(room);
    else groups.set(room.id, { room, rates: [room] });
  }
  const available = (group: { rates: Room[] }) => group.rates.some(rate => rate.available > 0);
  return Array.from(groups.values()).sort((a, b) => Number(available(b)) - Number(available(a)));
}
