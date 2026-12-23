import type { AccommodationType, Reservation, Stay } from './preview-data.ts';
import type { Charge } from './rates.ts';

export const unavailablePromotion = 'This promotion is unavailable for the selected stay. Remove the code to continue.';
export type Selection = { code?: string; extras?: Record<string, number> };
export type Addon = {
  category?: 'activity' | 'addon';
  photoId?: string;
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  amount: number;
  limit: number;
  basis: 'booking' | 'ride' | 'night' | 'person' | 'person-night';
  rooms: string[];
};
// Activity fulfillment is still staff-managed. Older rides may predate categories.
export function isActivity(item: Pick<Addon, 'category'> & { basis?: Addon['basis'] }) {
  return item.category === 'activity' || (!item.category && item.basis === 'ride');
}

export type Promotion = {
  code: string;
  enabled: boolean;
  amount: number;
  percent: boolean;
  rooms: string[];
  from: string;
  to: string;
  first: string;
  last: string;
  minimum: number;
  nights: number;
  limit: number;
};
export type Catalog = { included: Record<string, number>; fee: number; addons: Addon[]; promotions: Promotion[] };
export const emptyCatalog: Catalog = { included: {}, fee: 0, addons: [], promotions: [] };
// Use a stable ID across demo reads so renaming or disabling the ride survives reloads.
const skyBikeId = 'c33489a2-4553-4f35-9ef3-80158e022df0';
export function demoCatalog(catalog: Catalog = emptyCatalog): Catalog {
  if (catalog.addons.some(a => a.id === skyBikeId || a.name.trim().toLowerCase() === 'sky bike')) return catalog;
  const ride: Addon = {
    id: skyBikeId, category: 'activity', name: 'Sky Bike', description: '',
    basis: 'ride', amount: 50000, limit: 4, rooms: [], enabled: true,
  };
  return { ...catalog, addons: [...catalog.addons, ride] };
}

export type Adjustment = {
  addonId?: string;
  category?: Addon['category'];
  basis?: Addon['basis'];
  kind?: 'extra' | 'addon' | 'promotion';
  label: string;
  quantity: number;
  amount: number;
  total: number;
};
export type Purchase = { selection?: Selection; adjustments?: Adjustment[]; redeemed?: string[] };
export function normalize(s: Selection = {}) {
  return {
    code: s.code?.trim().toUpperCase() || '',
    extras: Object.fromEntries(
      Object.entries(s.extras ?? {})
        .filter(([, v]) => v)
        .sort()
    ),
  };
}
export const sameSelection = (a?: Selection, b?: Selection) =>
  JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

export function catalogProblem(c: Catalog, rooms: AccommodationType[]) {
  const photos = c.addons.filter(a => a.photoId);
  if (photos.some(a => a.category !== 'activity') || new Set(photos.map(a => a.photoId)).size !== photos.length)
    return 'Choose a separate photo for each activity.';
  if (Object.entries(c.included).some(([id, n]) => !rooms.some((r) => r.id === id && n <= r.occupancy)))
    return 'Included guests must fit each space.';
  if (
    new Set(c.addons.map((a) => a.id)).size !== c.addons.length ||
    new Set(c.promotions.map((p) => p.code)).size !== c.promotions.length
  )
    return 'Use unique add-ons and promotion codes.';
  for (const p of c.promotions) {
    if (p.from > p.to || p.first > p.last || (p.percent && p.amount > 100))
      return 'Check promotional dates and discount percentage.';
  }
  if ([...c.addons, ...c.promotions].some((item) => item.rooms.some((id) => !rooms.some((r) => r.id === id))))
    return 'Unknown eligible space.';
}

export function promotionUses(bookings: readonly Reservation[], code: string, excludeReference?: string) {
  return bookings.filter(
    (r) =>
      r.reference !== excludeReference &&
      (r.redeemed?.includes(code) ||
        (r.selection?.code === code &&
          (r.status === 'confirmed' ||
            (r.status === 'pending' && (!r.holdUntil || Date.parse(r.holdUntil) > Date.now())))))
  ).length;
}

export function quoteAddons(
  catalog: Catalog, extras: Record<string, number>, party: number, periods: number,
  units: Reservation['units'], editing?: Reservation, keepBooked = false
): Adjustment[] | { error: string } {
  const lines: Adjustment[] = [];
  for (const [id, qty] of Object.entries(extras)) {
    const item = catalog.addons.find(a => a.id === id);
    const saved = editing?.adjustments?.find(a => a.addonId === id);
    const previous = editing?.selection?.extras?.[id] ?? 0;
    const basis = saved?.basis ?? item?.basis;
    const quantity = qty * (basis?.includes('person') ? party : 1) * (basis?.includes('night') ? periods : 1);
    const retained = keepBooked && saved && qty <= previous && quantity <= saved.quantity;
    if (!basis || !Number.isSafeInteger(qty) || qty < 1 || (!retained && (
      !item?.enabled || qty > item.limit || (item.rooms.length && !units.some(u => item.rooms.includes(u.type)))
    ))) return { error: 'Check the selected add-ons and quantity limits.' };
    const amount = saved?.amount ?? item!.amount;
    lines.push({
      kind: 'addon', addonId: id, category: saved?.category ?? item?.category ?? 'addon',
      label: saved?.label ?? item!.name, basis, quantity, amount, total: quantity * amount,
    });
  }
  return lines;
}

export function calculateExtras(
  c: Catalog,
  input: Selection,
  stay: Stay,
  party: number,
  units: Reservation['units'],
  rooms: readonly AccommodationType[],
  charges: Charge[],
  bookings: Reservation[],
  today: string,
  editing?: Reservation
) {
  const selection = normalize(input);
  const adjustments: Adjustment[] = [];
  const periods = Math.max(1, (Date.parse(stay.departure) - Date.parse(stay.arrival)) / 86400000);
  const included = units.reduce(
    (n, u) => n + Math.min(c.included[u.type] ?? Infinity, rooms.find((r) => r.id === u.type)!.occupancy),
    0
  );
  function add(kind: Adjustment['kind'], label: string, quantity: number, amount: number) {
    adjustments.push({ kind, label, quantity, amount, total: quantity * amount });
  }
  if (party > included && c.fee) add('extra', 'Extra guests', (party - included) * periods, c.fee);
  const lines = quoteAddons(c, selection.extras, party, periods, units, editing);
  if ('error' in lines) return lines;
  adjustments.push(...lines);
  if (selection.code) {
    const p = c.promotions.find((item) => item.code === selection.code);
    const used = promotionUses(bookings, selection.code, editing?.reference);
    const subtotal = charges
      .filter((line) => !p?.rooms.length || p.rooms.includes(line.roomId ?? ''))
      .reduce((n, line) => n + line.price * line.quantity * line.hours, 0);
    const last =
      stay.schedule && stay.schedule.kind !== 'overnight'
        ? stay.arrival
        : new Date(Date.parse(stay.departure) - 86400000).toISOString().slice(0, 10);
    const retained = editing?.selection?.code === selection.code;
    if (
      !p?.enabled ||
      !subtotal ||
      (!retained && (today < p.from || today > p.to)) ||
      stay.arrival < p.first ||
      last > p.last ||
      periods < p.nights ||
      subtotal < p.minimum ||
      (used >= p.limit && !retained && !editing?.redeemed?.includes(selection.code))
    )
      return { error: unavailablePromotion };
    add(
      'promotion',
      'Promotion · ' + p.code,
      1,
      -Math.min(subtotal, p.percent ? Math.round((subtotal * p.amount) / 100) : p.amount)
    );
  }
  return { selection, adjustments };
}

export function retainRedemption(r: Reservation) {
  const code = r.selection?.code;
  return code && r.status === 'confirmed' && !r.redeemed?.includes(code)
    ? { ...r, redeemed: [...(r.redeemed ?? []), code] }
    : r;
}
