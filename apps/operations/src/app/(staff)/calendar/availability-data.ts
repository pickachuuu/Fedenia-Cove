import {
  modificationHold, blockStart, blockEnd, unitName, activeUnits, formatArrivalTime, begins, ends, dayMinute, categoriesFor, categoryId, type ResortPolicy, type AccommodationType, accommodationTypes, addDays, overnightUnits, ratesFor, compactAccommodationName, displayDeparture, isClosedBooking, nights, quantitiesForUnits,
  type Guest, type Reservation,
} from '../../../features/reservations/preview-data';

export const daysInWeek = 7;

export const allAccommodations = { id: 'all', label: 'All spaces' };

export function categoryFilters(policy: ResortPolicy | undefined, rooms: AccommodationType[]) {
  return categoriesFor(policy).filter(item => !item.archived).map(item => ({
    id: 'category:' + item.id,
    label: item.name,
    matches: (id: string) => rooms.some(room => room.id === id && categoryId(room) === item.id),
  }));
}

export const accommodationFilters = (rooms: AccommodationType[]) => rooms.flatMap(room => [
  { id:room.id, label:compactAccommodationName(room.name) },
  ...activeUnits(room).map(u => ({ id:'unit:' + u.id, label:u.name })),
]);

// Project each expanded line once. Booking references still open the original reservation.
export function calendarInventory(rooms: AccommodationType[], reservations: Reservation[], expanded: string[], filter: string) {
  const parents = new Map<string, AccommodationType>();
  const projected = rooms.flatMap(room => {
    const units = activeUnits(room);
    if (!units.length || (!expanded.includes(room.id) && !filter.startsWith('unit:'))) return [room];
    return units.filter(u => !filter.startsWith('unit:') || filter === 'unit:' + u.id).map(unit => {
      const id = 'unit:' + unit.id;
      parents.set(id, room);
      return { ...room, id, name: unit.name, capacity: 1, physical:[unit], blocks: room.blocks?.filter(b => b.unitId === unit.id) };
    });
  });
  return { parents, rooms: projected, reservations: !parents.size ? reservations : reservations.map(r => ({
    ...r, units: r.units.map(line => {
      const id = 'unit:' + line.assignment?.unitId;
      return parents.has(id) ? { ...line, type:id } : line;
    }),
  })) };
}

// Draw only the portions of the proposed assignments outside the existing
// stay. The original reservation keeps its own bar and opens the same record.
function paymentSpans(reservations: Reservation[]) {
  return reservations.flatMap(r => {
    const held = modificationHold(r)?.held;
    if (!held) return [];
    return held.units.flatMap(line => {
      const unitId = line.assignment?.unitId;
      const original = r.units.find(u => u.assignment?.unitId === unitId);
      const from = begins(held), until = ends(held) + (line.cleaning ?? 0);
      const spans = original ? [[from, Math.min(until, begins(r))],
        [Math.max(from, ends(r) + (original.cleaning ?? 0)), until]] : [[from, until]];
      return spans.filter(([start, end]) => end > start).map(([start, end]) => ({
        id: r.reference + '-' + unitId + '-' + start, reference: r.reference, type: line.type, unitId, start, end,
      }));
    });
  });
}

function dayBlocks(room: AccommodationType, day: string, holds: ReturnType<typeof paymentSpans>) {
  const midnight = dayMinute(day);
  const closures = (room.blocks ?? []).flatMap(b => {
    const start = Math.max(0, blockStart(b) - midnight), end = Math.min(1440, blockEnd(b) - midnight);
    if (end <= start) return [];
    const name = unitName(room, b.unitId) ?? room.name;
    const full = start === 0 && end === 1440;
    const label = name + (full ? '' : ' · ' + formatArrivalTime(start) + ' – ' + (end === 1440 ? 'midnight' : formatArrivalTime(end))) + ' · ' + b.reason;
    return [{ ...b, start, end, label, full }];
  });
  const payments = holds.flatMap(span => {
    if (span.type !== room.id && room.id !== 'unit:' + span.unitId) return [];
    const start = Math.max(0, span.start - midnight), end = Math.min(1440, span.end - midnight);
    if (end <= start) return [];
    return [{ ...span, start, end, full: start === 0 && end === 1440, kind: 'payment' as const,
      units: 1, label: 'Change payment hold · ' + span.reference + ' · ' + (unitName(room, span.unitId) ?? room.name) }];
  });
  return [...closures, ...payments];
}

export function weekBeginning(date: string) {
  const weekday = new Date(date).getUTCDay();
  return addDays(date, -((weekday + 6) % daysInWeek));
}

export function matchesCalendarGuest(first: Guest, second: Guest) {
  const normalizedName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-PH');
  if (normalizedName(first.name) !== normalizedName(second.name)) return false;

  const normalizedPhone = (phone: string) => phone.replace(/\D/g, '').replace(/^(?:63|0)(?=9\d{9}$)/, '');
  const contacts = [
    [first.email.trim().toLowerCase(), second.email.trim().toLowerCase()],
    [normalizedPhone(first.phone), normalizedPhone(second.phone)],
  ].filter(([left, right]) => left && right);

  return !contacts.length || contacts.some(([left, right]) => left === right);
}

export type CalendarBookingFilter = {
  kind: 'guest' | 'stay';
  booking: Pick<Reservation, 'reference' | 'guest'>;
};

export function matchesCalendarBooking(filter: CalendarBookingFilter, booking: Reservation) {
  return filter.kind === 'stay' ? filter.booking.reference === booking.reference : matchesCalendarGuest(filter.booking.guest, booking.guest);
}

export type BookingBar = {
  reservation: Reservation;
  units: number;
  firstNight: number;
  checkout: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  lane: number;
};

function soldOutRanges(availability: number[]) {
  const ranges: { start: number; end: number }[] = [];
  availability.forEach((units, index) => {
    if (units > 0) return;
    const previous = ranges.at(-1);
    if (previous?.end === index) previous.end = index + 1;
    else ranges.push({ start: index, end: index + 1 });
  });
  return ranges;
}

export function weeklyAvailability(weekStart: string, reservations: Reservation[], bookingFilter?: CalendarBookingFilter, rooms: readonly AccommodationType[] = accommodationTypes) {
  const holds = paymentSpans(reservations);
  const weekEnd = addDays(weekStart, daysInWeek);
  const dates = Array.from({ length: daysInWeek }, (_, day) => addDays(weekStart, day));
  const stays = reservations
    .filter(item => !isClosedBooking(item.status) && item.arrival < weekEnd && displayDeparture(item) > weekStart)
    .map((reservation) => {
      const { arrival } = reservation;
      const departure = displayDeparture(reservation);
      return {
        reservation,
        quantities: quantitiesForUnits(reservation.units),
        firstNight: Math.max(0, nights({ arrival: weekStart, departure: arrival })),
        checkout: Math.min(daysInWeek, nights({ arrival: weekStart, departure })),
        continuesBefore: arrival < weekStart,
        continuesAfter: departure > weekEnd,
      };
    })
    .sort((a, b) => a.firstNight - b.firstNight || b.checkout - a.checkout);

  const rows = rooms.map((type) => {
    const laneCheckouts: number[] = [];
    const bookings: BookingBar[] = [];
    for (const { quantities, ...stay } of stays) {
      const units = stay.reservation.wholeResort ? type.capacity : quantities[type.id] ?? 0;
      if (!units) continue;
      if (bookingFilter && !matchesCalendarBooking(bookingFilter, stay.reservation)) continue;

      // A booking can use a lane again on the previous booking's checkout date.
      const freeLane = laneCheckouts.findIndex((checkout) => checkout <= stay.firstNight);
      const lane = freeLane === -1 ? laneCheckouts.length : freeLane;
      laneCheckouts[lane] = stay.checkout;
      bookings.push({ ...stay, units, lane });
    }

    const timedOnly = !ratesFor(type).some(rate => rate.kind === 'overnight');
    const availability = dates.map(arrival => overnightUnits(type, arrival, reservations) ?? 0);
    const periods = dates.map(day => dayBlocks(type, day, holds));
    const blocked = periods.map(list => list.reduce((sum,b) => sum + (b.full ? b.units : 0), 0));
    return {
      type,
      bookings,
      availability,
      timedOnly,
      soldOut: !timedOnly && type.capacity > 1 ? soldOutRanges(availability.map((count, i) => count + blocked[i])) : [],
      closures: periods.flatMap((list, start) => list.length ? [{
        start, end:start + 1, blocked: blocked[start], payment:list.some(b => b.kind === 'payment'), partial:list.some(b => !b.full), label:list.map(b => b.label).join(' · '),
      }] : []),
    };
  });

  return { dates, rows };
}

export function dailyAvailability(date: string, reservations: Reservation[], rooms: AccommodationType[], filter?: CalendarBookingFilter) {
  const holds = paymentSpans(reservations);
  const midnight = dayMinute(date);
  const stays = reservations
    .filter(r => !isClosedBooking(r.status) && (!filter || matchesCalendarBooking(filter, r)))
    .map(reservation => ({
      reservation, start: begins(reservation) - midnight, end: ends(reservation) - midnight,
    }))
    .filter(stay => stay.start < 1440 && stay.end > -1440)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  return rooms.map(type => {
    const lanes: number[] = [];
    const bookings = stays.flatMap(stay => {
      const units = stay.reservation.units.filter(unit => unit.type === type.id);
      const count = stay.reservation.wholeResort ? type.capacity : units.length;
      // Use the cleaning time captured at booking, as in peakCommitments.
      const ready = stay.end + (units[0]?.cleaning ?? 0);
      if (!count || ready <= 0) return [];
      const allDay = stay.start <= 0 && stay.end >= 1440;
      let lane = 0;
      if (!allDay) {
        const free = lanes.findIndex(end => end <= stay.start);
        lane = free < 0 ? lanes.length : free;
        lanes[lane] = ready;
      }
      return [{ ...stay, ready, lane, count, allDay }];
    });
    const periods = filter ? [] : dayBlocks(type, date, holds);
    const blocks = periods.filter(b => b.full);
    const timedBlocks = periods.filter(b => !b.full).sort((a,b) => a.start - b.start).map(b => {
      let lane = lanes.findIndex(end => end <= b.start);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = b.end;
      return { ...b, lane };
    });
    // These columns separate concurrent stays, not assigned physical units.
    const columns = Math.max(1, lanes.length);
    const allDay = bookings.filter(b => b.allDay);
    const occupied = allDay.reduce((sum, b) => sum + b.count, 0) + blocks.reduce((sum, b) => sum + b.units, 0);
    return { type, bookings: bookings.filter(b => !b.allDay), allDay, blocks, timedBlocks, columns, occupied };
  });
}
