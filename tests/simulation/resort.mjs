import { readFileSync } from 'node:fs';
import { guestCatalog } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { sampleListings } from '../../supabase/functions/_shared/demo/listing-defaults.ts';
import { defaultTerms } from '../../supabase/functions/_shared/demo/rates.ts';

// Stable IDs for fictional records only. The hosted test suite uses its own private tokens.
export const fixtureId = (n) => 'fc000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
export const breakfast = fixtureId(1);
export const weekend = [5, 6];
export const nextDate = (date, delta) => new Date(Date.parse(date) + delta * 86400000).toISOString().slice(0, 10);
export const peak = (date) => ['12-24', '12-25', '12-31', '01-01'].includes(date.slice(5));

export function generator(seed) {
  let state = seed;
  return (count) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state * count) / 4294967296);
  };
}

export function guest(n) {
  const first = ['Mika', 'Paolo', 'Dani', 'Kai', 'Lena', 'Rafa', 'Cleo', 'Tomas', 'Ana', 'Nico', 'Rina'];
  const last = [
    'Reyes',
    'Cruz',
    'Dizon',
    'Garcia',
    'Santos',
    'Tan',
    'Luna',
    'Lim',
    'Flores',
    'Diaz',
    'Lopez',
    'Chua',
  ];
  return {
    name: first[n % first.length] + ' ' + last[Math.floor(n / first.length) % last.length] + ' (Test ' + n + ')',
    email: 'guest-' + n + '@resort.example.test',
    phone: '000' + String(n).padStart(8, '0'),
  };
}

export function resort(start) {
  const styles = [
    ['pearl-garden-room', 4200, 3000, 2],
    ['habagat-pool-villa', 14500, 8500, 6],
    ['coral-family-loft', 6800, 0, 4],
    ['sunset-cove-villa', 8900, 0, 4],
    ['bougainvillea-suite', 5300, 0, 2],
    ['amihan-beach-cottage', 0, 2500, 6],
  ];
  const photos = {};
  const assets = new Set();
  const rooms = Array.from({ length: 20 }, (_, i) => {
    const [slug, overnight, day, occupancy] = styles[i % styles.length];
    const tier = Math.floor(i / styles.length);
    const id = tier ? fixtureId(100 + i) : [...guestCatalog].find(([, key]) => key === slug)[0];
    const name =
      slug
        .split('-')
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join(' ') + ['', ' · Terrace', ' · Courtyard', ' · Annex'][tier];
    const listing = sampleListings.find((s) => s.slug === slug);
    const captions = {};
    const photoIds = listing.photos.map((index, j) => {
      const photo = fixtureId(1000 + i * 10 + j);
      photos[photo] = slug + '/' + (index + 1);
      captions[photo] = listing.captions[j] ?? name;
      assets.add(photos[photo]);
      return photo;
    });
    const nightlyPrice = overnight ? overnight * 100 + tier * 25000 : 0;
    const capacity = 1 + (i % 4);
    return {
      id,
      name,
      capacity,
      occupancy,
      photoIds,
      nightlyPrice,
      minimumNights: i % 7 === 3 ? 2 : 1,
      category: !overnight ? 'cottage' : slug.endsWith('villa') ? 'villa' : 'room',
      cleaning: [30, 60, 90][i % 3],
      physical: Array.from({ length: capacity }, (_, j) => ({
        id: fixtureId(2000 + i * 10 + j),
        name: name + ' ' + (101 + j),
      })),
      website: {
        published: true,
        description: listing.description,
        heading: listing.heading,
        story: listing.story,
        typeLabel: listing.type,
        features: listing.features,
        captions,
      },
      rates: [
        ...(overnight ? [{ kind: 'overnight', start: 840, end: 720, price: nightlyPrice }] : []),
        ...(day ? [{ kind: 'day', start: 480, end: 1020, price: day * 100 + tier * 10000 }] : []),
      ],
    };
  });
  for (const path of assets)
    for (const size of ['card', 'thumbnail', 'gallery']) {
      const file = 'apps/website/public/booking-concepts/' + path + '-' + size + '.webp';
      if (readFileSync(file).toString('ascii', 8, 12) !== 'WEBP') throw Error('Invalid fixture image ' + file);
    }
  const holidays = Array.from({ length: 110 }, (_, i) => nextDate(start, i)).filter(peak);
  const rule = { enabled: true, kinds: ['overnight'], rooms: [] };
  const policy = {
    start: 840,
    end: 720,
    cleaning: 60,
    terms: { ...defaultTerms },
    rules: [
      { ...rule, name: 'Peak weekends', scope: 'weekday', days: weekend, percent: 15 },
      ...holidays.map((date) => ({ ...rule, name: 'Holiday ' + date, scope: 'date', date, percent: 25 })),
    ],
    catalog: {
      included: {},
      fee: 0,
      addons: [
        {
          id: breakfast,
          name: 'Breakfast',
          description: 'Per guest each morning',
          basis: 'person-night',
          amount: 35000,
          limit: 1,
          rooms: [],
          enabled: true,
        },
      ],
      promotions: [
        {
          code: 'COVE10',
          enabled: true,
          amount: 10,
          percent: true,
          rooms: [],
          from: start,
          to: nextDate(start, 109),
          first: start,
          last: nextDate(start, 109),
          nights: 1,
          minimum: 0,
          limit: 10000,
        },
      ],
    },
  };
  return { rooms, policy, photos };
}
