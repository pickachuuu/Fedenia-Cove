import { dayOnly } from './catalog.ts';
import { normalize, quoteAddons, calculateExtras, emptyCatalog, sameSelection, type Purchase, type Selection } from './commerce.ts';
export * from './commerce.ts';
import { modificationHold, localMinute, blockStart, blockEnd, freeUnits } from './physical.ts';
export * from './physical.ts';
import { adjustedRate, bookingRestriction, defaultTerms, type BookingTerms, type Charge, defaultPolicy, resortSchedule, type ResortPolicy, begins, dayMinute, duration, ends, matchesRate, overnight, rateLabels, ratesFor, sameSchedule, validSchedule, type Rate, type Schedule } from './rates.ts';
export * from './rates.ts';
export * from './catalog.ts';
import { parseDate } from '@internationalized/date';

const sampleGuestRoom = { id: 'guest-room', name: 'Sample Guest Room', occupancy: 2, capacity: 4, nightlyPrice: 420_000 } as const;
const sampleCoveVilla = { id: 'villa', name: 'Sample Cove Villa', occupancy: 4, capacity: 2, nightlyPrice: 790_000 } as const;

const cottageDay = { kind: 'day', start: 480, end: 1020 } satisfies Schedule;
const cottagePrice = 250_000;

const sampleCategories = [
  { prefix: 'cottage', name: 'Cottage', occupancy: 4, nightlyPrice: 0 },
  { prefix: 'full-room', name: 'Full Guest Room', occupancy: 2, nightlyPrice: 420_000 },
  { prefix: 'couples-room', name: 'Compact Couples’ Room', occupancy: 2, nightlyPrice: 300_000 },
] as const;

export const accommodationTypes = [
  sampleGuestRoom,
  sampleCoveVilla,
  ...sampleCategories.flatMap(({ prefix, name, occupancy, nightlyPrice }) =>
    Array.from({ length: 6 }, (_, index) => ({
      id: `${prefix}-${index + 1}` as const,
      name: `Sample ${name} ${index + 1}`,
      occupancy,
      capacity: 1,
      nightlyPrice,
      ...(prefix === 'cottage' ? {
        category: 'cottage', bookingType: 'day' as const, rates: [{ ...cottageDay, price: cottagePrice }],
      } : {}),
    }))),
] as const;

export type PhysicalUnit = { id: string; name: string; archived?: boolean };
export type Assignment = {
  unitId: string; name: string; source: 'auto' | 'manual' | 'migration'; locked: boolean;
  from: number; until: number;
};
export type RoomBlock = Stay & {
  unitId?: string;
  startMinute?: number;
  endMinute?: number;
  releasedAt?: string;
  releasedBy?: string;
  id: string;
  units: number;
  kind: 'maintenance' | 'out';
  reason: string;
};
export type AccommodationType = {
  physical?: PhysicalUnit[];
  website?: import('./guest-catalog.ts').WebsiteListing;
  photoIds?: string[];
  category?: string;
  bookingType?: import('./catalog.ts').BookingType;
  facility?: boolean;
  id: string;
  name: string;
  occupancy: number;
  capacity: number;
  nightlyPrice: number;
  customHours?: boolean;
  customCleaning?: boolean;
  minimumNights?: number;
  rates?: Rate[];
  cleaning?: number;
  blocks?: RoomBlock[];
};
export type AccommodationId = AccommodationType['id'];
export type Quantities = Partial<Record<AccommodationId, number>>;
export type Stay = { schedule?: Schedule; arrival: string; departure: string };
export type Guest = { name: string; email: string; phone: string };
export type GuestProfile = Guest & { id: string; createdAt: string; updatedAt: string; actor: string };
export type GuestNote = { id: string; actor: string; at: string; body: string } &
  ({ guestId: string; reference?: never } | { reference: string; guestId?: never });

function phoneKey(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.replace(/^0(?=9\d{9}$)/, '63');
}

export function matchesGuest(guest: Guest, query: string) {
  const key = query.trim().toLowerCase();
  const digits = phoneKey(key);
  return guest.name.toLowerCase().includes(key) || guest.email.toLowerCase().includes(key)
    || (!!digits && /^[+()\d\s-]+$/.test(key) && phoneKey(guest.phone).includes(digits));
}

export function sameContact(a: Guest, b: Guest) {
  const phone = phoneKey(a.phone);
  return (!!phone && phone === phoneKey(b.phone)) ||
    (!!a.email.trim() && a.email.trim().toLowerCase() === b.email.trim().toLowerCase());
}

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'no_show' | 'expired';
export type BookingSource = 'staff' | 'website';
export type StayAction = 'check-in' | 'check-out';
export type ReservationException = 'cancel' | 'no-show' | 'undo-check-in';
export type ActivityChange = { label: string; previous?: string; value: string };
export type Activity = { message: string; actor: string; at: string; changes?: ActivityChange[] };
export const offlineDepositMessage = 'Offline deposit recorded';
export const offlinePaymentMessage = 'Offline payment recorded';
export const sampleLoadedMessage = 'Example reservation loaded';

export type Unit = { lineId?: string; assignment?: Assignment; cleaning?: number; ratePrice?: number; type: AccommodationId; name: string; nightlyPrice: number };
export type WholeResortTerms = { total: number; deposit: number; holdUntil?: string };
type Quote = WholeResortTerms & Purchase & { terms?: BookingTerms; charges?: Charge[]; units: Unit[]; wholeResort?: true };

export const wholeResortLabel = 'Entire resort';
export const resortCapacity = (rooms: readonly AccommodationType[]) => rooms.filter(type => !type.facility && ratesFor(type).some(rate => rate.kind === 'overnight')).reduce((total, type) => total + type.occupancy * type.capacity, 0);

export const cancellationReasons = ['Guest request', 'Change of plans', 'Duplicate booking', 'Payment issue', 'Resort closure', 'Other'] as const;
export type CancellationReason = typeof cancellationReasons[number];

export type Reservation = Stay & Quote & {
  companionReference?: string;
  cancellationReason?: CancellationReason;
  // Calendar-only projection, without guest messages, prices or receipts.
  inventoryHold?: { until: string; held: Stay & { units: Unit[] } };
  requests?: import('./requests.ts').GuestRequest[];
  createdAt?: string;
  emailScheduleStartedAt?: string;
  reference: string;
  guest: Guest;
  guestId?: string;
  source: BookingSource;
  expectedArrivalMinutes?: number;
  partySize: number;
  status: BookingStatus;
  checkedInAt?: string;
  checkedOutAt?: string;
  deposits: { amount: number; paymentReference: string; at: string; provider?: 'paymongo'; method?: string }[];
  activity: Activity[];
};

export const bookingLabels: Record<BookingStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  no_show: 'No show',
  expired: 'Expired',
};

export const bookingSourceLabels: Record<BookingSource, string> = {
  website: 'Website',
  staff: 'Staff-entered',
};

export const exceptionLabels: Record<ReservationException, string> = {
  cancel: 'Cancel reservation',
  'no-show': 'Mark as no-show',
  'undo-check-in': 'Undo check-in',
};

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const currencyFormatter = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const arrivalTimeFormatter = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC',
});
const stayEventFormatter = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});
const nightInMilliseconds = 86_400_000;

export const formatDate = (date: string) => dateFormatter.format(new Date(date));
export const formatArrivalTime = (minutes: number) => arrivalTimeFormatter.format(new Date(minutes * 60_000));
export const formatStayEvent = (at: string) => stayEventFormatter.format(new Date(at));
export const formatMoney = (centavos: number) => currencyFormatter.format(centavos / 100);
export const addDays = (date: string, days: number) => parseDate(date).add({ days }).toString();
export const nights = ({ arrival, departure }: Stay) => (Date.parse(departure) - Date.parse(arrival)) / nightInMilliseconds;
export function displayDeparture(stay: Stay) {
  return stay.schedule && stay.schedule.kind !== 'overnight' && stay.schedule.end ? addDays(stay.departure, 1) : stay.departure;
}
export const includesNight = (stay: Stay, date: string) => stay.arrival <= date && date < displayDeparture(stay);
export function scheduleLabel({ schedule = overnight }: Stay) {
  return rateLabels[schedule.kind] + ' · ' + formatArrivalTime(schedule.start) + ' – ' + formatArrivalTime(schedule.end);
}
// Staff receipts and external refund references share one ledger per property.
export function hasPaymentReference(bookings: readonly Reservation[], reference: string) {
  const key = reference.trim().toLowerCase();
  if (/^(pm:|pay_|ref_)/.test(key)) return true; // Reserved for provider-verified transactions.
  return bookings.some(r => r.deposits.some(p => p.paymentReference.trim().toLowerCase() === key));
}
export const amountReceived = (reservation: Reservation) => reservation.deposits.reduce((sum, item) => sum + item.amount, 0);
export function refundableAmount(r: Reservation) {
  const paid = amountReceived(r);
  // Only offline credits may be returned through the manual receipt form.
  const offline = r.deposits.reduce((sum, p) => sum + (p.provider === 'paymongo' ? 0 : p.amount), 0);
  const eligible = isClosedBooking(r.status) ? paid : paid - r.total;
  return Math.max(0, Math.min(eligible, offline));
}
export const isClosedBooking = (status: BookingStatus) => status === 'cancelled' || status === 'no_show' || status === 'expired';

export function depositSummary(reservation: Reservation) {
  const received = Math.min(reservation.deposit, amountReceived(reservation));
  const due = isClosedBooking(reservation.status) ? null : Math.max(0, reservation.deposit - received);
  return { received, due };
}

export function remainingBalance(reservation: Reservation) {
  return isClosedBooking(reservation.status) ? null : Math.max(0, reservation.total - amountReceived(reservation));
}

export function stayStatusLabel(reservation: Reservation) {
  if (isClosedBooking(reservation.status)) return 'Not applicable';
  if (reservation.checkedOutAt) return 'Checked out';
  if (reservation.checkedInAt) return 'Checked in';
  return 'Expected';
}

export function isStayLocked(reservation: Reservation) {
  return isClosedBooking(reservation.status) || !!reservation.checkedOutAt;
}

export function nextStayAction(reservation: Reservation, propertyDate: string): StayAction | undefined {
  if (isStayLocked(reservation)) return;
  if (reservation.arrival > propertyDate) return;
  if (reservation.checkedInAt) return 'check-out';
  // The assignment no longer covers a new arrival at or after scheduled departure.
  if (reservation.status === 'confirmed' && ends(reservation) > Math.max(dayMinute(propertyDate), localMinute()))
    return 'check-in';
}

export function lateCancellation(booking: Reservation, now = Date.now()) {
  return !!booking.terms && begins(booking) - localMinute(now) <= booking.terms.cutoffHours * 60;
}

export function needsCancellationReview(booking: Reservation) {
  return !booking.terms || lateCancellation(booking);
}

export function reservationExceptions(reservation: Reservation, propertyDate: string): ReservationException[] {
  if (isStayLocked(reservation)) return [];
  if (reservation.checkedInAt) return ['undo-check-in'];
  return reservation.arrival <= propertyDate ? ['no-show', 'cancel'] : ['cancel'];
}

export function parseDepositAmount(value: string) {
  const amount = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) return;

  const [pesos, centavos = ''] = amount.split('.');
  return Number(pesos) * 100 + Number(centavos.padEnd(2, '0'));
}

export function getUpcomingArrivals(today: string, reservations: Reservation[]) {
  const cutoff = addDays(today, 7);
  const arrivalsByDate = new Map<string, Reservation[]>();
  for (const reservation of reservations) {
    const { arrival, status } = reservation;
    if (isClosedBooking(status) || arrival < today || arrival > cutoff) continue;
    const arrivals = arrivalsByDate.get(arrival);
    if (arrivals) arrivals.push(reservation);
    else arrivalsByDate.set(arrival, [reservation]);
  }

  const arrivalDays = [...arrivalsByDate].sort(([first], [second]) => first.localeCompare(second));
  const minutesInDay = 24 * 60;
  for (const [, arrivals] of arrivalDays) {
    arrivals.sort((first, second) => (first.expectedArrivalMinutes ?? minutesInDay) - (second.expectedArrivalMinutes ?? minutesInDay));
  }
  return arrivalDays;
}

export function readDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  try {
    return parseDate(value).toString() === value ? value : undefined;
  } catch {
    return undefined;
  }
}

export function compactAccommodationName(name: string) {
  return name.replace(/^Sample /, '').replace(/^Full Guest Room /, 'Full Room ').replace(/^Compact Couples’ Room /, 'Couples’ Room ');
}

export function accommodationGroups(units: Unit[]) {
  const groups = new Map<string, { id: string; name: string; count: number }>();
  for (const { type, name } of units) {
    const group = groups.get(type);
    if (group) group.count++;
    else groups.set(type, { id: type, name, count: 1 });
  }
  return [...groups.values()];
}

export function accommodationSummary({ units, wholeResort }: Pick<Reservation, 'units' | 'wholeResort'>) {
  return wholeResort ? wholeResortLabel : accommodationGroups(units).map(({ name, count }) => `${count} × ${name}`).join(', ');
}

export function extrasSummary(r: Reservation) {
  return r.adjustments?.map(a => a.quantity + ' × ' + a.label + ' · ' + formatMoney(a.total)).join(', ') || 'None';
}

export function stayActivityChanges(before: Reservation, after: Reservation): ActivityChange[] {
  return [
    { label: 'Rate and time', previous: scheduleLabel(before), value: scheduleLabel(after) },
    { label: 'Check-in', previous: formatDate(before.arrival), value: formatDate(after.arrival) },
    { label: 'Check-out', previous: formatDate(before.departure), value: formatDate(after.departure) },
    { label: 'Guests', previous: String(before.partySize), value: String(after.partySize) },
    { label: 'Inventory', previous: accommodationSummary(before), value: accommodationSummary(after) },
    { label: 'Extras and discounts', previous: extrasSummary(before), value: extrasSummary(after) },
    { label: 'Stay total', previous: formatMoney(before.total), value: formatMoney(after.total) },
    ...(before.wholeResort || after.wholeResort ? [
      { label: 'Required deposit', previous: formatMoney(before.deposit), value: formatMoney(after.deposit) },
      { label: 'Hold expires', previous: before.holdUntil ? formatStayEvent(before.holdUntil) : 'Not set', value: after.holdUntil ? formatStayEvent(after.holdUntil) : 'Not set' },
    ] : []),
  ].filter(({ previous, value }) => previous !== value);
}

export function bookingStatusChange(before: BookingStatus, after: BookingStatus): ActivityChange {
  return { label: 'Booking status', previous: bookingLabels[before], value: bookingLabels[after] };
}

export function quantitiesForUnits(units: Unit[]): Quantities {
  const quantities: Quantities = {};
  for (const { type } of units) quantities[type] = (quantities[type] ?? 0) + 1;
  return quantities;
}

export function reservationStayChanged(reservation: Reservation, stay: Stay, quantities: Quantities, wholeResort?: WholeResortTerms) {
  if (!sameSchedule(reservation, stay) || stay.arrival !== reservation.arrival || stay.departure !== reservation.departure) return true;
  if (Boolean(wholeResort) !== Boolean(reservation.wholeResort)) return true;
  if (wholeResort) return wholeResort.total !== reservation.total || wholeResort.deposit !== reservation.deposit || wholeResort.holdUntil !== reservation.holdUntil;

  const previousQuantities = quantitiesForUnits(reservation.units);
  return [...Object.keys(previousQuantities), ...Object.keys(quantities)].some((id) => (previousQuantities[id] ?? 0) !== (quantities[id] ?? 0));
}

export function wholeResortConflict(stay: Stay, reservations: Reservation[], editingReference?: string, rooms: readonly AccommodationType[] = []) {
  let firstConflict: string | undefined;
  const cleaning = new Map(rooms.map(room => [room.id, room.cleaning ?? 0]));
  for (const reservation of reservations) {
    if (reservation.reference === editingReference || isClosedBooking(reservation.status)) continue;
    const held = modificationHold(reservation)?.held;
    if (held && begins(held) < ends(stay) + Math.max(0, ...held.units.map(u => cleaning.get(u.type) ?? 0)) &&
        ends(held) + Math.max(0, ...held.units.map(u => u.cleaning ?? 0)) > begins(stay)) {
      const date = held.arrival > stay.arrival ? held.arrival : stay.arrival;
      if (!firstConflict || date < firstConflict) firstConflict = date;
    }
    const cleanup = reservation.wholeResort ? Math.max(0, ...cleaning.values())
      : Math.max(0, ...reservation.units.map(unit => cleaning.get(unit.type) ?? 0));
    const buffer = Math.max(0, ...reservation.units.map(unit => unit.cleaning ?? 0));
    if (ends(reservation) + buffer <= begins(stay) || begins(reservation) >= ends(stay) + cleanup) continue;
    const date = reservation.arrival > stay.arrival ? reservation.arrival : stay.arrival;
    if (!firstConflict || date < firstConflict) firstConflict = date;
  }
  return firstConflict;
}

// Sweep overlapping intervals. Simultaneous departures release inventory before arrivals.
export function peakCommitments(type: AccommodationType, stay: Stay, reservations: Reservation[], editingReference?: string, fullDay = false) {
  const from = fullDay ? dayMinute(stay.arrival) : begins(stay);
  const to = fullDay ? dayMinute(stay.departure) : ends(stay) + (type.cleaning ?? 0);
  const changes = new Map<number, number>();
  function reserve(start: number, end: number, count: number) {
    if (end <= from || start >= to || !count) return;
    start = Math.max(start, from);
    changes.set(start, (changes.get(start) ?? 0) + count);
    changes.set(end, (changes.get(end) ?? 0) - count);
  }
  for (const booking of reservations) {
    if (booking.reference === editingReference || isClosedBooking(booking.status)) continue;
    const units = booking.units.filter(unit => unit.type === type.id);
    reserve(begins(booking), ends(booking) + (units[0]?.cleaning ?? 0), booking.wholeResort ? type.capacity : units.length);
  }
  for (const block of type.blocks ?? []) reserve(blockStart(block), blockEnd(block), block.units);
  let occupied = 0;
  let peak = 0;
  for (const time of [...changes.keys()].sort((a, b) => a - b)) {
    occupied += changes.get(time)!;
    peak = Math.max(peak, occupied);
  }
  return peak;
}

export function availableUnits(type: AccommodationType, stay: Stay, reservations: Reservation[], editingReference?: string, fullDay = false) {
  if (fullDay ? stay.arrival >= stay.departure : !validSchedule(stay)) return 0;
  if (type.physical) return freeUnits(type, fullDay ? dayMinute(stay.arrival) : begins(stay),
    fullDay ? dayMinute(stay.departure) : ends(stay) + (type.cleaning ?? 0), reservations, editingReference).length;
  return Math.max(0, type.capacity - peakCommitments(type, stay, reservations, editingReference, fullDay));
}

// A room sold only for shorter visits contributes no overnight capacity.
export function overnightUnits(room: AccommodationType, arrival: string, reservations: Reservation[]) {
  const rate = ratesFor(room).find(rate => rate.kind === 'overnight');
  if (!rate || rate.kind !== 'overnight') return null;
  const schedule = { kind: rate.kind, start: rate.start, end: rate.end };
  return availableUnits(room, { arrival, departure: addDays(arrival, 1), schedule }, reservations);
}

export function getNightAvailability(day: string, reservations: Reservation[], rooms: readonly AccommodationType[] = accommodationTypes) {
  const byRoom = new Map(rooms.map(type => [type.id, overnightUnits(type, day, reservations) ?? 0] as const));
  const total = [...byRoom.values()].reduce((sum, available) => sum + available, 0);
  return { byRoom, total };
}

export function exclusiveProblem(stay: Stay, guests: number, rooms: readonly AccommodationType[],
  reservations: Reservation[], policy: ResortPolicy, editing?: Reservation) {
  if (!rooms.length) return 'Add inventory before booking the entire resort.';
  const day = stay.schedule?.kind === 'day';
  const plan = policy.exclusive?.day;
  const unchanged = editing?.wholeResort && sameSchedule(stay, editing)
    && stay.arrival === editing.arrival && stay.departure === editing.departure;
  if (!unchanged && (day ? !plan || plan.start !== stay.schedule?.start || plan.end !== stay.schedule?.end
    : !sameSchedule(stay, { ...stay, schedule: resortSchedule(policy) }))) return 'Choose a configured resort package.';
  const limit = day ? Math.max(plan?.guests ?? 0, unchanged ? editing!.partySize : 0) : resortCapacity(rooms);
  if (!limit) return 'No overnight accommodation is configured.';
  if (guests > limit) return `This package allows up to ${limit} guests.`;
  const closed = rooms.find(room => room.blocks?.some(block =>
    blockEnd(block) > blockStart(block) && blockStart(block) < ends(stay) + (room.cleaning ?? 0) && blockEnd(block) > begins(stay)));
  if (closed) return compactAccommodationName(closed.name) + ' is closed during this period.';
  const conflict = wholeResortConflict(stay, reservations, editing?.reference, rooms);
  if (conflict) return `Unavailable on ${formatDate(conflict)} due to a booking, hold or cleaning time.`;
}

function requiredDeposit(total: number, terms: BookingTerms, booked?: Reservation) {
  if (booked?.status === 'confirmed') return Math.min(total, booked.deposit);
  return total ? Math.max(1, Math.round(total * terms.depositPercent / 100)) : 0;
}

export function quoteStay(stay: Stay, partySize: number, quantities: Quantities, reservations: Reservation[], editing?: Reservation,
  wholeResort?: WholeResortTerms, rooms: readonly AccommodationType[] = accommodationTypes, policy: ResortPolicy = defaultPolicy, today?: string, selection:Selection = editing?.selection ?? {}): Quote | { error: string } {
  if (!readDate(stay.arrival) || !readDate(stay.departure) || !validSchedule(stay)) {
    return { error: 'Select valid dates and times for this rate.' } as const;
  }
  if (!Number.isSafeInteger(partySize) || partySize < 1) {
    return { error: 'Enter the number of guests.' } as const;
  }

  const terms = policy.terms ?? defaultTerms;
  const sameStay = editing && !reservationStayChanged(editing, stay, quantities, wholeResort);
  const unchanged = sameStay && sameSelection(editing.selection, selection);
  // Changing quantities alone must not reprice the rooms, guest fees or a redeemed promotion.
  const next = normalize(selection);
  if (editing && sameStay && !wholeResort && !unchanged && partySize === editing.partySize &&
      next.code === normalize(editing.selection).code) {
    const lines = quoteAddons(policy.catalog ?? emptyCatalog, next.extras, partySize,
      Math.max(1, nights(stay)), editing.units, editing, true);
    if ('error' in lines) return lines;
    const old = editing.adjustments ?? [];
    const subtotal = editing.total - old.reduce((sum, a) => sum + (a.kind === 'addon' ? a.total : 0), 0);
    const total = lines.reduce((sum, a) => sum + a.total, subtotal);
    if (!Number.isSafeInteger(total * 100) || total < 0) return { error: 'The stay total exceeds the supported amount.' };
    const deposit = requiredDeposit(total, editing.terms ?? terms, editing);
    return { units: editing.units, charges: editing.charges, terms: editing.terms, selection: next,
      adjustments: [...old.filter(a => a.kind === 'extra'), ...lines, ...old.filter(a => a.kind === 'promotion')],
      total, deposit };
  }
  const problem = bookingRestriction(stay, terms, editing?.arrival === stay.arrival ? undefined : today);
  if ((!unchanged || partySize!==editing?.partySize) && problem) return { error: problem };
  if (wholeResort) {
    const { total, deposit, holdUntil } = wholeResort;
    if (!Number.isSafeInteger(total) || total <= 0) return { error: 'Enter a package total greater than zero.' };
    if (!Number.isSafeInteger(deposit) || deposit < 0 || deposit > total) return { error: 'Enter a deposit between zero and the package total.' };
    if (holdUntil && (!Number.isFinite(Date.parse(holdUntil)) || Date.parse(holdUntil) <= Date.now())) {
      return { error: 'Choose a hold expiry in the future.' };
    }
    const unavailable = exclusiveProblem(stay, partySize, rooms, reservations, policy, editing);
    if (unavailable) return { error: unavailable };

    const units = rooms.flatMap(({ id, name, capacity, nightlyPrice, cleaning }) =>
      Array.from({ length: capacity }, () => ({ type: id, name, nightlyPrice, cleaning })));
    return { wholeResort: true, total, deposit, holdUntil, units, selection:undefined, adjustments:undefined, charges: undefined, terms: unchanged ? editing.terms : terms };
  }

  const keepsStay = unchanged && (partySize === editing.partySize || !policy.catalog?.fee && !editing.adjustments?.length);
  if (keepsStay && partySize === editing.partySize) {
    return { units: editing.units, total: editing.total, deposit: editing.deposit, terms: editing.terms, charges: editing.charges, selection:editing.selection, adjustments:editing.adjustments };
  }

  if (Object.keys(quantities).some(id => quantities[id] && !rooms.some(room => room.id === id))) {
    return { error: 'A selected accommodation is no longer available.' };
  }
  const selected = rooms.filter(room => quantities[room.id]);
  if (selected.some(room => room.facility) && selected.some(room => !room.facility)) {
    return { error: 'Book facilities separately from accommodation.' };
  }
  const units: Unit[] = [];
  let occupancy = 0;
  for (const type of rooms) {
    const count = quantities[type.id] ?? 0;
    if (count === 0) continue;
    if (!keepsStay && (stay.schedule ?? overnight).kind === 'overnight' && nights(stay) < (type.minimumNights ?? 1)) {
      return { error: type.name + ' requires at least ' + type.minimumNights + ' nights.' };
    }
    if (!keepsStay && dayOnly(type) && stay.arrival !== stay.departure)
      return { error: type.name + ' is for day use only.' };
    const rate = ratesFor(type).find(rate => matchesRate(rate, stay));
    if (!rate && !keepsStay) return { error: type.name + ' does not offer this rate for the selected time.' };
    const available = keepsStay ? editing.units.filter((unit) => unit.type === type.id).length
      : availableUnits(type, stay, reservations, editing?.reference);
    if (!Number.isSafeInteger(count) || count < 0 || count > available) {
      return { error: `Only ${available} ${type.name} units are available for this time.` };
    }
    occupancy += type.occupancy * count;
    for (let unit = 0; unit < count; unit++) {
      units.push({ type: type.id, name: type.name, nightlyPrice: type.nightlyPrice, cleaning: type.cleaning, ratePrice: rate?.price });
    }
  }

  if (!units.length) return { error: 'Select at least one available accommodation.' } as const;
  if (partySize > occupancy) return { error: `The selected units accommodate ${occupancy}. Select enough accommodation for ${partySize} guests.` } as const;
  if (keepsStay) {
    return { units: editing.units, total: editing.total, deposit: editing.deposit, terms: editing.terms, charges: editing.charges, selection:editing.selection, adjustments:editing.adjustments };
  }

  const kind = stay.schedule?.kind ?? 'overnight';
  // Guest counts affect per-person fees, not the agreed room nights or policy.
  const savedPricing = sameStay && editing?.charges?.length ? editing : undefined;
  const charges: Charge[] = savedPricing?.charges?.map(({ discount, ...charge }) => charge) ?? [];
  const hours = kind === 'hourly' ? duration(stay) : 1;
  const periods = kind === 'overnight' ? nights(stay) : 1;
  let total = charges.reduce((sum, c) => sum + c.price * c.quantity * c.hours, 0);
  for (const room of savedPricing ? [] : selected) {
    const quantity = quantities[room.id]!;
    const base = units.find(unit => unit.type === room.id)!.ratePrice!;
    for (let i = 0; i < periods; i++) {
      const date = addDays(stay.arrival, i);
      const { price, percent } = adjustedRate(policy.rules ?? [], room.id, kind, date, base);
      charges.push({ roomId:room.id, date, name: room.name, base, percent, price, quantity, hours });
      total += price * quantity * hours;
    }
  }
  const extras = calculateExtras(policy.catalog ?? emptyCatalog, selection, stay, partySize, units, rooms, charges, reservations, today ?? stay.arrival, editing);
  if ('error' in extras) return extras;
  for (const item of extras.adjustments) total += item.total;
  const discount = extras.adjustments.find(item => item.kind === 'promotion');
  if (discount) {
    const scope = policy.catalog?.promotions.find(p => p.code === extras.selection.code)?.rooms;
    const eligible = charges.filter(c => !scope?.length || scope.includes(c.roomId!));
    const subtotal = eligible.reduce((sum, c) => sum + c.price * c.quantity * c.hours, 0);
    // Round cumulative shares so line discounts sum to the exact saved promotion.
    let gross = 0, allocated = 0;
    for (const c of eligible) {
      gross += c.price * c.quantity * c.hours;
      const share = Math.round(-discount.total * (gross / subtotal));
      c.discount = share - allocated;
      allocated = share;
    }
  }
  if (!Number.isSafeInteger(total * 100)) return { error: 'The stay total exceeds the supported amount.' };
  const agreedTerms = savedPricing?.terms ?? terms;
  // A revised headcount requires the agreed percentage of the new total.
  // Extras-only edits keep a confirmed booking's original deposit target.
  const deposit = requiredDeposit(total, agreedTerms, savedPricing?.partySize === partySize ? savedPricing : undefined);
  return { ...extras, units: savedPricing?.units ?? units, total, charges, terms: agreedTerms, deposit } satisfies Quote;
}

function withExampleHistory(reservation: Reservation, startDate: string): Reservation {
  const eventDate = (days: number, time: string, date = startDate) => new Date(`${addDays(date, days)}T${time}:00+08:00`).toISOString();
  const actor = 'reservations_staff';
  const created = { message: 'Reservation created', at: eventDate(-12, '10:30'), actor };
  const confirmationDeposit = (days: number, time: string) => ({
    amount: reservation.deposit, paymentReference: `${reservation.reference}-DEP`, at: eventDate(days, time),
  });

  switch (reservation.reference) {
    case 'SAMPLE-001': {
      const original = {
        ...reservation,
        departure: addDays(reservation.departure, -1),
        partySize: 2,
        units: reservation.units.slice(0, 1),
        total: reservation.units[0].nightlyPrice,
      };
      const firstDeposit = { amount: 300_000, paymentReference: 'SAMPLE-DEP-001A', at: eventDate(-9, '11:15') };
      const secondDeposit = { amount: reservation.deposit - firstDeposit.amount, paymentReference: 'SAMPLE-DEP-001B', at: eventDate(-3, '15:20') };
      return {
        ...reservation,
        deposits: [secondDeposit, firstDeposit],
        activity: [
          {
            message: 'Expected arrival time updated',
            at: eventDate(-1, '09:45'),
            actor,
            changes: [{ label: 'Expected arrival', value: formatArrivalTime(14 * 60 + 30) }],
          },
          {
            message: offlineDepositMessage,
            at: secondDeposit.at,
            actor,
            changes: [bookingStatusChange('pending', 'confirmed')],
          },
          { message: 'Stay details updated', at: eventDate(-6, '13:10'), actor, changes: stayActivityChanges(original, reservation) },
          { message: offlineDepositMessage, at: firstDeposit.at, actor },
          created,
        ],
      };
    }
    case 'SAMPLE-002': {
      const installment = { amount: 200_000, paymentReference: 'SAMPLE-DEP-002A', at: eventDate(-4, '11:20') };
      return {
        ...reservation,
        deposits: [installment],
        activity: [
          { message: 'Guest details updated', actor, at: eventDate(-2, '14:30'), changes: [{ label: 'Lead guest', value: 'Updated' }] },
          { message: offlineDepositMessage, actor, at: installment.at },
          created,
        ],
      };
    }
    case 'SAMPLE-003':
      return {
        ...reservation,
        activity: [
          {
            message: 'Reservation cancelled',
            actor: 'resort_admin',
            at: eventDate(-1, '16:10'),
            changes: [bookingStatusChange('pending', 'cancelled')],
          },
          created,
        ],
      };
    case 'SAMPLE-004': {
      const original = {
        ...reservation,
        arrival: addDays(reservation.arrival, -1),
        departure: addDays(reservation.departure, -1),
      };
      const receipt = confirmationDeposit(-8, '11:10');
      return {
        ...reservation,
        guest: { ...reservation.guest, email: 'nina.dizon@example.test' },
        deposits: [receipt],
        activity: [
          {
            message: 'Guest details updated', actor, at: eventDate(-2, '16:45'),
            changes: [{ label: 'Email', value: 'Added' }],
          },
          { message: 'Stay details updated', actor, at: eventDate(-5, '14:30'), changes: stayActivityChanges(original, reservation) },
          {
            message: offlineDepositMessage, actor, at: receipt.at,
            changes: [bookingStatusChange('pending', 'confirmed')],
          },
          created,
        ],
      };
    }
    case 'SAMPLE-005': {
      const original = {
        ...reservation,
        partySize: 2,
        units: reservation.units.slice(0, 1),
        total: reservation.units[0].nightlyPrice * nights(reservation),
      };
      return {
        ...reservation,
        activity: [
          { message: 'Stay details updated', actor, at: eventDate(-1, '15:30'), changes: stayActivityChanges(original, reservation) },
          created,
        ],
      };
    }
    case 'SAMPLE-022': {
      const receipt = confirmationDeposit(-7, '10:40');
      const lateArrival = formatArrivalTime(17 * 60);
      return {
        ...reservation,
        deposits: [receipt],
        activity: [
          {
            message: 'Expected arrival time cleared', actor, at: eventDate(-1, '10:15'),
            changes: [{ label: 'Expected arrival', previous: lateArrival, value: 'Not set' }],
          },
          {
            message: 'Expected arrival time updated', actor, at: eventDate(-4, '14:20'),
            changes: [{ label: 'Expected arrival', previous: 'Not set', value: lateArrival }],
          },
          {
            message: offlineDepositMessage, actor, at: receipt.at,
            changes: [bookingStatusChange('pending', 'confirmed')],
          },
          created,
        ],
      };
    }
    case 'SAMPLE-036': {
      if (!reservation.checkedInAt) return reservation;
      const receipt = confirmationDeposit(-6, '11:25');
      const payment = {
        amount: reservation.total - receipt.amount,
        paymentReference: `${reservation.reference}-BAL`,
        at: eventDate(0, '14:15', reservation.arrival),
      };
      const checkInChange = { label: 'Stay status', previous: 'Expected', value: 'Checked in' };
      return {
        ...reservation,
        deposits: [payment, receipt],
        activity: [
          {
            message: offlinePaymentMessage, actor, at: payment.at,
            changes: [{ label: 'Balance due', previous: formatMoney(payment.amount), value: formatMoney(0) }],
          },
          { message: 'Guest checked in', actor, at: reservation.checkedInAt, changes: [checkInChange] },
          {
            message: 'Check-in undone', actor: 'resort_admin', at: eventDate(0, '13:45', reservation.arrival),
            changes: [{ label: 'Stay status', previous: 'Checked in', value: 'Expected' }],
          },
          {
            message: 'Guest checked in', actor, at: eventDate(0, '13:40', reservation.arrival),
            changes: [checkInChange],
          },
          {
            message: offlineDepositMessage, actor, at: receipt.at,
            changes: [bookingStatusChange('pending', 'confirmed')],
          },
          created,
        ],
      };
    }
    default:
      return reservation;
  }
}

export function sampleReservations(startDate: string): Reservation[] {
  const examples: ReadonlyArray<readonly [
    name: string, arrivalOffset: number, length: number, rooms: AccommodationId | readonly AccommodationId[],
    status: BookingStatus, details?: { expectedArrivalMinutes?: number; isCheckedIn?: boolean; source?: BookingSource },
  ]> = [
    ['Alex Cruz', 0, 2, ['villa', 'guest-room'], 'confirmed', { expectedArrivalMinutes: 14 * 60 + 30, source: 'website' }],
    ['Sam Reyes', 2, 3, 'guest-room', 'pending', { source: 'website' }],
    ['Casey Santos', 4, 2, 'guest-room', 'cancelled'],
    ['Nina Dizon', -1, 4, 'guest-room', 'confirmed', { source: 'website' }],
    ['Luis Medina', 0, 2, ['guest-room', 'couples-room-4'], 'pending'],
    ['Jessa Lim', 3, 4, 'guest-room', 'confirmed'],
    ['Drew Navarro', 0, 3, 'villa', 'pending'],
    ['Mae Torres', 2, 3, 'villa', 'confirmed', { source: 'website' }],
    ['Paolo Tan', 5, 4, 'villa', 'confirmed'],
    ['Mara Bautista', 0, 0, 'cottage-1', 'confirmed'],
    ['Lea Mendoza', 4, 0, 'cottage-1', 'pending', { source: 'website' }],
    ['Rafi Villanueva', 1, 0, 'cottage-2', 'confirmed'],
    ['Tessa Garcia', 4, 0, 'cottage-2', 'confirmed'],
    ['Sofia Rivera', 0, 0, 'cottage-3', 'pending'],
    ['Milo Flores', 3, 0, 'cottage-4', 'confirmed'],
    ['Isabel Ramos', 0, 0, 'cottage-5', 'confirmed', { expectedArrivalMinutes: 16 * 60 }],
    ['Mika Ong', 4, 0, 'cottage-6', 'pending'],
    ['Lian Mercado', 0, 3, 'full-room-1', 'confirmed'],
    ['Dani Velasco', 3, 2, 'full-room-1', 'pending'],
    ['Jules Romero', 1, 4, 'full-room-2', 'confirmed'],
    ['Bea Aquino', 4, 3, 'full-room-3', 'confirmed', { source: 'website' }],
    ['Gio Rosales', -2, 4, 'full-room-4', 'confirmed'],
    ['Kit Salazar', 3, 5, 'full-room-5', 'pending'],
    ['Ren Pineda', 5, 3, 'full-room-6', 'confirmed'],
    ['Ari Gomez', 0, 2, 'couples-room-1', 'confirmed', { source: 'website' }],
    ['Faye Robles', 2, 3, 'couples-room-2', 'pending'],
    ['Cleo Pascual', 0, 4, 'couples-room-3', 'confirmed'],
    ['Noel de Leon', 4, 4, 'couples-room-4', 'confirmed'],
    ['Iya Valdez', 5, 3, 'couples-room-5', 'pending'],
    ['Max Soriano', 1, 5, 'couples-room-6', 'confirmed'],
    ['Mia Alcantara', 7, 3, 'guest-room', 'confirmed', { source: 'website' }],
    ['Ben Feliciano', 7, 0, 'cottage-1', 'confirmed'],
    ['Ana Macaraeg', 8, 0, 'cottage-3', 'pending'],
    ['Lucia Reyes', 9, 4, 'full-room-3', 'confirmed'],
    ['Enzo Cruz', 10, 3, 'couples-room-1', 'confirmed'],
    ['Toni Villanueva', -2, 2, 'full-room-5', 'confirmed', { isCheckedIn: true }],
    ['Kai dela Cruz', -1, 2, 'full-room-6', 'confirmed', { isCheckedIn: true, source: 'website' }],
    ['Lara Flores', -3, 2, 'couples-room-2', 'confirmed', { isCheckedIn: true }],
  ];
  const at = new Date(`${startDate}T00:00:00+08:00`).toISOString();

  return examples.map(([name, start, length, rooms, status, details], index) => {
    const { expectedArrivalMinutes, isCheckedIn, source = 'staff' } = details ?? {};
    const roomIds = typeof rooms === 'string' ? [rooms] : rooms;
    const schedule = length === 0 ? cottageDay : overnight;
    const units = roomIds.map((room) => {
      const type = accommodationTypes.find(({ id }) => id === room);
      if (!type) throw new Error(`Unknown sample accommodation: ${room}`);
      const rate = ratesFor(type).find(rate => rate.kind === schedule.kind);
      if (!rate) throw new Error('Invalid sample rate for ' + room);
      return { type: type.id, name: type.name, nightlyPrice: type.nightlyPrice, ratePrice: rate.price };
    });
    const total = units.reduce((sum, unit) => sum + unit.ratePrice, 0) * (length || 1);
    const deposit = Math.round(total / 2);
    const arrival = addDays(startDate, start);
    const checkedInAt = isCheckedIn ? new Date(`${arrival}T14:00:00+08:00`).toISOString() : undefined;
    const depositAt = isCheckedIn ? new Date(`${arrival}T00:00:00+08:00`).toISOString() : at;
    return withExampleHistory({
      reference: `SAMPLE-${String(index + 1).padStart(3, '0')}`,
      guest: {
        name,
        email: name.toLowerCase().replaceAll(' ', '.') + '@example.test',
        phone: '0900 000 ' + String(index + 1).padStart(4, '0'),
      },
      source,
      arrival,
      schedule,
      departure: addDays(arrival, length),
      expectedArrivalMinutes,
      partySize: units.length * 2,
      units,
      total,
      deposit,
      status,
      checkedInAt,
      deposits: status === 'confirmed' ? [{ amount: deposit, paymentReference: 'SAMPLE-' + String(index + 1).padStart(3, '0') + '-DEP', at: depositAt }] : [],
      activity: checkedInAt ? [{ message: 'Guest checked in', actor: 'reservations_staff', at: checkedInAt }]
        : [{ message: sampleLoadedMessage, actor: 'Preview', at }],
    }, startDate);
  });
}

// Explicit sample references link repeat visits without matching guests by contact details.
export function samplePastStays(startDate: string, bookings: Reservation[]): Reservation[] {
  const visits: [booking: number, daysAgo: number, nights: number][] = [
    [1, 172, 3], [1, 46, 2], [25, 108, 2], [25, 23, 3], [21, 56, 2],
    [32, 91, 1], [27, 72, 3], [4, 137, 4], [8, 35, 2], [10, 84, 2],
    [16, 193, 3], [20, 62, 1], [30, 124, 2], [31, 14, 3], [36, 47, 2],
    [8, 203, 3], [25, 246, 2], [33, 158, 2],
  ];
  return visits.map(([number, daysAgo, length], index) => {
    const original = bookings.find(item => item.reference === 'SAMPLE-' + String(number).padStart(3, '0'));
    if (!original?.guestId) throw new Error('Missing guest for sample stay ' + number);
    const { guest, guestId, units, partySize, source } = original;
    const reference = 'SAMPLE-' + String(bookings.length + index + 1).padStart(3, '0');
    const arrival = addDays(startDate, -daysAgo);
    const schedule = original.schedule ?? overnight;
    const day = schedule.kind === 'day';
    const departure = day ? arrival : addDays(arrival, length);
    const booked = new Date(addDays(arrival, -7 - index) + 'T10:30:00+08:00').toISOString();
    const checkedInAt = new Date(arrival + (day ? 'T08:30:00+08:00' : 'T14:30:00+08:00')).toISOString();
    const checkedOutAt = new Date(departure + (day ? 'T16:45:00+08:00' : 'T10:45:00+08:00')).toISOString();
    const total = units.reduce((sum, unit) => sum + (unit.ratePrice ?? unit.nightlyPrice) * (day ? 1 : length), 0);
    const deposit = Math.round(total / 2);
    return {
      reference, guest, guestId, units: structuredClone(units), partySize, source, schedule, arrival, departure, checkedInAt, checkedOutAt,
      status: 'confirmed', total, deposit,
      deposits: [
        { amount: deposit, at: booked, paymentReference: reference + '-DEP' },
        { amount: total - deposit, at: checkedInAt, paymentReference: reference + '-BAL' },
      ],
      activity: [
        { actor: 'Preview', at: checkedOutAt, message: 'Guest checked out' },
        { actor: 'Preview', at: checkedInAt, message: 'Guest checked in' },
        { actor: 'Preview', at: booked, message: sampleLoadedMessage },
      ],
    };
  });
}
