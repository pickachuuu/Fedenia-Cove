import { ratesFor, validateRates } from './rates.ts';
import {
  resortCapacity, accommodationTypes, addDays, compactAccommodationName, isClosedBooking, peakCommitments,
  type AccommodationType, type Reservation, type RoomBlock,
} from './preview-data.ts';

export function sampleRooms(today: string): AccommodationType[] {
  const examples: Record<string, RoomBlock> = {
    'full-room-3': { id: 'cooling', units: 1, kind: 'maintenance', reason: 'Air conditioning service',
      arrival: today, departure: addDays(today, 2) },
    'couples-room-5': { id: 'plumbing', units: 1, kind: 'out', reason: 'Bathroom repairs',
      arrival: today, departure: addDays(today, 4) },
    'cottage-4': { id: 'deck', units: 1, kind: 'maintenance', reason: 'Deck inspection',
      arrival: addDays(today, 7), departure: addDays(today, 8) },
  };
  return accommodationTypes.map((room) => ({ ...room, blocks: examples[room.id] ? [examples[room.id]] : [] }));
}

export function validateRoom(room: AccommodationType, rooms: AccommodationType[], reservations: Reservation[], today: string) {
  const key = (name: string) => compactAccommodationName(name).trim().replace(/\s+/g, ' ').toLowerCase();
  if (!key(room.name)) return 'Enter an inventory name.';
  if (rooms.some((other) => other.id !== room.id && key(other.name) === key(room.name))) return 'That name already exists.';
  if (![room.occupancy, room.capacity].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 999)) {
    return 'Use whole numbers from 1 to 999 for units and guests.';
  }
  const problem = validateRates(ratesFor(room), room.cleaning ?? 0);
  if (problem) return problem;
  const original = rooms.find(({ id }) => id === room.id);
  if (!original) return;
  const active = reservations.filter((item) => !isClosedBooking(item.status) && item.departure >= today);
  if (!!original.facility !== !!room.facility && active.some(item =>
    !item.wholeResort && item.units.some(unit => unit.type === room.id))) {
    return 'Keep the current inventory type until existing bookings finish.';
  }
  const updated = rooms.map(item => item.id === room.id ? room : item);
  if (active.some(item => item.wholeResort && item.schedule?.kind !== 'day' && item.partySize > resortCapacity(updated))) {
    return 'Keep enough sleeping capacity for existing entire-resort stays.';
  }
  if (room.capacity < original.capacity) {
    const peak = peakCommitments(original, { arrival: today, departure: '9999-12-31' }, reservations, undefined, true);
    if (room.capacity < peak) return `Keep at least ${peak} units for existing bookings and blocks.`;
  }
  if (room.occupancy < original.occupancy) {
    const sizes = new Map(rooms.map((item) => [item.id, item.id === room.id ? room.occupancy : item.occupancy]));
    if (active.some((item) => !item.wholeResort && item.units.some((unit) => unit.type === room.id) &&
      item.units.reduce((sum, unit) => sum + (sizes.get(unit.type) ?? 0), 0) < item.partySize)) {
      return 'The guest limit is too low for an existing stay.';
    }
  }
}
