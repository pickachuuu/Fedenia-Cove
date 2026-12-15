import {
  type AccommodationType, accommodationTypes, addDays, overnightUnits, ratesFor, compactAccommodationName, displayDeparture, isClosedBooking, nights, quantitiesForUnits,
  type Guest, type Reservation,
} from '../../../features/reservations/preview-data';

export const daysInWeek = 7;

const accommodationCategories = [
  { prefix: 'villa', label: 'Villas' },
  { prefix: 'cottage', label: 'Cottages' },
  { prefix: 'full-room', label: 'Full rooms' },
  { prefix: 'couples-room', label: 'Couples’ rooms' },
];

export const allAccommodations = { id: 'all', label: 'All accommodations' };

export const categoryFilters = accommodationCategories.map(({ prefix, label }) => ({
  id: `category:${prefix}`,
  label,
  matches: (id: string) => id === prefix || id.startsWith(prefix + '-'),
}));

export const accommodationFilters = (rooms: AccommodationType[]) => rooms.map(({ id, name }) => ({ id, label: compactAccommodationName(name) }));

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

function closureRanges(blocked: number[], capacity: number) {
  const ranges: { start: number; end: number; blocked: number }[] = [];
  blocked.forEach((units, index) => {
    if (!units) return;
    const previous = ranges.at(-1);
    if (units === capacity && previous?.end === index && previous.blocked === capacity) {
      previous.end = index + 1;
    } else {
      ranges.push({ start: index, end: index + 1, blocked: units });
    }
  });
  return ranges;
}

export function weeklyAvailability(weekStart: string, reservations: Reservation[], bookingFilter?: CalendarBookingFilter, rooms: readonly AccommodationType[] = accommodationTypes) {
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
    const blocked = dates.map((day) => type.blocks?.reduce((sum, block) =>
      block.arrival <= day && day < block.departure ? sum + block.units : sum, 0) ?? 0);
    return {
      type,
      bookings,
      availability,
      timedOnly,
      soldOut: !timedOnly && type.capacity > 1 ? soldOutRanges(availability.map((count, i) => count + blocked[i])) : [],
      closures: closureRanges(blocked, type.capacity),
    };
  });

  return { dates, rows };
}
