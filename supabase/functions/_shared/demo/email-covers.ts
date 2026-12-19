import { guestCatalog } from './guest-catalog.ts';
import { ratesFor, type AccommodationType } from './preview-data.ts';
import type { Communication } from './communications.ts';

export function emailCover(room: AccommodationType) {
  if (!guestCatalog.has(room.id) || room.facility || !room.physical ||
    !ratesFor(room).some(rate => rate.kind === 'overnight')) return;
  return room.photoIds?.find(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
}

// Match by booked type, never by the order of the current inventory.
// Older communications have only a text snapshot. Only match an unambiguous exact name.
export function emailCovers(message: Pick<Communication, 'rooms' | 'body'>, rooms: AccommodationType[]) {
  const line = message.body.split('\n\n')[2]?.split('\n')[1]?.replace(/^Accommodation: /, '');
  const entries = message.rooms?.map(({id, name, count}) => ({
    room: rooms.find(room => room.id === id), label: count + ' × ' + name,
  })) ?? line?.split(/, (?=\d+ × )/).map(label => {
    const matches = rooms.filter(room => room.name === label.replace(/^\d+ × /, ''));
    return { room: matches.length === 1 ? matches[0] : undefined, label };
  });
  if (!entries || entries.map(entry => entry.label).join(', ') !== line) return [];
  return entries.map(({room}) => room && emailCover(room));
}
