import { listedId, listingPhotos } from './guest-catalog.ts';
import { photoDimensions, photoSizes } from './photos.ts';
import type { AccommodationType } from './preview-data.ts';
import type { Communication } from './communications.ts';

// Preview and delivery must agree on which uploaded thumbnails are usable.
export async function emailThumbnail(file?: Blob | null) {
  if (!file?.size || file.size > 200_000) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = photoDimensions(bytes);
  if (size && size.every(n => n > 0 && n <= photoSizes.thumbnail)) return bytes;
}

function candidates(room: AccommodationType) {
  if (!listedId(room)) return [];
  return listingPhotos(room).filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
}

export function emailCover(room: AccommodationType) {
  return candidates(room)[0];
}

// Match by booked type, never by the order of the current inventory.
// Older communications have only a text snapshot. Only match an unambiguous exact name.
export function coverChoices(message: Pick<Communication, 'rooms' | 'body' | 'kind'>, rooms: AccommodationType[]) {
  if (message.kind === 'access') return [];
  const details = message.body.split('\n\n')[2];
  if (!details?.startsWith('Booking reference: ')) return [];
  const line = details.split('\n')[1]?.replace(/^Accommodation: /, '');
  const entries = message.rooms?.map(({id, name, count}) => ({
    room: rooms.find(room => room.id === id), label: count + ' × ' + name,
  })) ?? line?.split(/, (?=\d+ × )/).map(label => {
    const matches = rooms.filter(room => room.name === label.replace(/^\d+ × /, ''));
    return { room: matches.length === 1 ? matches[0] : undefined, label };
  });
  if (!entries || entries.map(entry => entry.label).join(', ') !== line) return [];
  return entries.map(({room}) => room ? candidates(room) : []);
}

// The first choice is also used for saved messages from before gallery fallback.
export function emailCovers(message: Pick<Communication, 'rooms' | 'body' | 'kind'>, rooms: AccommodationType[]) {
  return coverChoices(message, rooms).map(ids => ids[0]);
}

// Preserve the original positions even when a room has no usable cover.
export function loadCovers<T>(choices: string[][], load: (id: string) => Promise<T | undefined>, signal: AbortSignal) {
  return Promise.all(choices.map(async ids => {
    for (const id of ids) {
      if (signal.aborted) return;
      try {
        const photo = await load(id);
        if (photo) return photo;
      } catch { /* Try the next published photo of the same room. */ }
    }
  }));
}
