import type { AccommodationType } from './preview-data.ts';
import { sampleListings } from './listing-defaults.ts';

export type WebsiteListing = {
  published: boolean;
  typeLabel?: string;
  description: string;
  heading: string;
  story: string;
  features: string[];
  captions: Record<string, string>;
};

// Public links remain stable when staff rename a space.
export const guestCatalog = new Map([
  ['11bac785-fbb8-4bf9-b6f2-024bc2334876', 'amihan-beach-cottage'],
  ['0ea258cd-31fb-49a0-825d-a5d0fcf4044a', 'habagat-pool-villa'],
  ['198f4c27-3179-4835-9b31-ec8c655619f1', 'coral-family-loft'],
  ['90e785a7-9882-4f03-b0da-64c66b9b2253', 'pearl-garden-room'],
  ['facb1600-3754-4019-8872-e923f9416ffc', 'sunset-cove-villa'],
  ['52ae7f58-746b-475b-b21c-fb40442ea402', 'bougainvillea-suite'],
]);

export function listingFor(room?: AccommodationType): WebsiteListing {
  if (room?.website) return room.website;
  const sample = room && sampleListings.find(s => s.slug === guestCatalog.get(room.id));
  return {
    published: !!sample, typeLabel: sample?.type ?? '', description: sample?.description ?? '', heading: sample?.heading ?? '',
    story: sample?.story ?? '', features: sample?.features ?? [],
    captions: Object.fromEntries((room?.photoIds ?? []).map((id, i) =>
      [id, sample?.captions[sample.photos.indexOf(i)] ?? ''])),
  };
}

// Retain the same public reference after renaming or retiring a booked space.
export function publicId(id: string) {
  return guestCatalog.get(id) ?? 'stay-' + id.replaceAll('-', '');
}

export function listedId(room: AccommodationType) {
  if (room.facility || !room.physical || (room.rates && !room.rates.some(r => r.kind === 'overnight'))) return;
  if (room.website?.published ?? guestCatalog.has(room.id)) return publicId(room.id);
}
