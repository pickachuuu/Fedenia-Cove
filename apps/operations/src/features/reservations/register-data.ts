import { dayOnly, accommodationSummary, assignmentLabel, type AccommodationType, depositSummary, isClosedBooking, remainingBalance, stayStatusLabel, type BookingStatus, type Reservation, type Stay } from './preview-data';

export const registerViews = [
  { id: 'all', label: 'All bookings' },
  { id: 'arrivals', label: 'Arrivals' },
  { id: 'in-house', label: 'In-house' },
  { id: 'departures', label: 'Departures' },
  { id: 'relocation', label: 'Needs relocation' },
] as const;

export type RegisterView = (typeof registerViews)[number]['id'];

export type RegisterEntry = Stay & {
  reference: string;
  relocation?: boolean;
  guestName: string;
  expectedArrivalMinutes?: number;
  partySize: number;
  total: number;
  source: Reservation['source'];
  accommodation: string;
  roomNames: string[];
  status: BookingStatus;
  depositDue: number | null;
  balance: number | null;
  stayStatus: string;
  checkedInAt?: string;
  checkedOutAt?: string;
};

export function assignedRoomNames(reservation: Reservation, rooms: AccommodationType[]) {
  return reservation.wholeResort ? [] : reservation.units.flatMap(line => assignmentLabel(line, rooms) ?? []);
}

export function matchesBooking(guestName: string, reference: string, roomNames: string[], query: string) {
  return !query || guestName.toLocaleLowerCase('en-PH').includes(query) || reference.toLowerCase().includes(query) ||
    roomNames.some(name => name.toLocaleLowerCase('en-PH').includes(query));
}

export function toRegisterEntry(reservation: Reservation, rooms: AccommodationType[]): RegisterEntry {
  const { reference, guest, source, arrival, departure, status } = reservation;

  return {
    reference,
    guestName: guest.name,
    expectedArrivalMinutes: reservation.expectedArrivalMinutes,
    relocation: !reservation.wholeResort && departure > arrival && !reservation.checkedOutAt &&
      !isClosedBooking(status) && reservation.units.some(unit => rooms.some(room => room.id === unit.type && dayOnly(room))),
    partySize: reservation.partySize,
    total: reservation.total,
    source,
    schedule: reservation.schedule,
    arrival,
    departure,
    accommodation: accommodationSummary(reservation),
    roomNames: assignedRoomNames(reservation, rooms),
    status,
    depositDue: depositSummary(reservation).due,
    balance: remainingBalance(reservation),
    stayStatus: stayStatusLabel(reservation),
    checkedInAt: reservation.checkedInAt,
    checkedOutAt: reservation.checkedOutAt,
  };
}

export function isOverdue(entry: Pick<RegisterEntry, 'arrival' | 'departure' | 'checkedInAt' | 'checkedOutAt' | 'status'>, today: string) {
  return !isClosedBooking(entry.status) && !entry.checkedOutAt && (entry.checkedInAt ? entry.departure : entry.arrival) < today;
}

export function inRegisterView(entry: RegisterEntry, view: RegisterView, propertyDate: string) {
  if (view === 'relocation') return !!entry.relocation && (entry.departure >= propertyDate || !!entry.checkedInAt);
  if (view === 'all') return true;
  if (isClosedBooking(entry.status) || entry.checkedOutAt) return false;
  if (view === 'arrivals') return !entry.checkedInAt && entry.arrival <= propertyDate;
  return !!entry.checkedInAt && (view === 'in-house' || entry.departure <= propertyDate);
}
