import { sampleListings } from '../../../../supabase/functions/_shared/demo/listing-defaults';
import type { Space } from './spaces';

// Keep the pre-opening gallery independent of staff inventory and checkout.
const capacity: Record<string, number> = {
  'pearl-garden-room': 2,
  'habagat-pool-villa': 6,
  'bougainvillea-suite': 2,
  'coral-family-loft': 4,
  'amihan-beach-cottage': 2,
  'sunset-cove-villa': 4,
};

export const conceptSpaces: Space[] = sampleListings.map(({ slug, type, captions, description, heading, story, features }) => ({
  id: slug,
  overnight: slug !== 'amihan-beach-cottage',
  dayUse: ['amihan-beach-cottage', 'pearl-garden-room', 'habagat-pool-villa'].includes(slug),
  name: slug.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
  sleeps: capacity[slug],
  listing: { category: type, captions, description, heading, story, features },
  photos: captions.map((_, index) => {
    const path = '/booking-concepts/' + slug + '/' + (slug === 'amihan-beach-cottage' ? 4 : index + 1);
    return { card: path + '-card.webp', thumbnail: path + '-thumbnail.webp', gallery: path + '-gallery.webp' };
  }),
}));
