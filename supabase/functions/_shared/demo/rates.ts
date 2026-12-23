import { dayOnly } from './catalog.ts';
import type { AccommodationType, Stay } from './preview-data.ts';

export const rateLabels = { overnight: 'Overnight', day: 'Day use', fixed: 'Fixed duration', hourly: 'Hourly' };
export type RateKind = keyof typeof rateLabels;
export type Schedule = { kind: RateKind; start: number; end: number };
export type Rate = { price: number } & (
  { kind: 'overnight' | 'day'; start: number; end: number } |
  { kind: 'fixed' | 'hourly'; hours: number }
);
export const overnight = { kind: 'overnight', start: 840, end: 720 } satisfies Schedule;

export function ratesFor(room: AccommodationType): Rate[] {
  if (dayOnly(room) || room.facility) return (room.rates ?? []).filter(rate => rate.kind !== 'overnight');
  return room.rates ?? [{ ...overnight, price: room.nightlyPrice }];
}

export function validMinute(value: number) {
  return Number.isInteger(value) && value >= 0 && value < 1440;
}

export function validateRates(rates: Rate[], cleaning: number) {
  if (!Number.isInteger(cleaning) || cleaning < 0 || cleaning > 1440) return 'Allow 0 to 1,440 minutes for cleaning.';
  if (!rates.length || new Set(rates.map(rate => rate.kind)).size !== rates.length) return 'Choose a different type for each rate.';
  for (const rate of rates) {
    if (!Number.isSafeInteger(rate.price) || rate.price <= 0) return 'Enter a positive price with up to two decimal places for each rate.';
    if ('hours' in rate) {
      if (!Number.isInteger(rate.hours) || rate.hours < 1 || rate.hours > 24) return 'Choose a whole number of hours from 1 to 24.';
    } else {
      if (!validMinute(rate.start) || !validMinute(rate.end)) return 'Choose a start and end time.';
      if (rate.kind === 'day' && rate.end <= rate.start) return 'Day use must end later on the same day.';
    }
  }
}

// Property-local dates have a fixed UTC offset in Manila. Use minutes on a common
// timeline, independent of the device time zone. The end of each interval is open.
export const dayMinute = (date: string) => Date.parse(date) / 60000;
export const begins = (stay: Stay) => dayMinute(stay.arrival) + (stay.schedule ?? overnight).start;
export const ends = (stay: Stay) => dayMinute(stay.departure) + (stay.schedule ?? overnight).end;
export const duration = (stay: Stay) => (ends(stay) - begins(stay)) / 60;

export function validSchedule(stay: Stay) {
  const { kind, start, end } = stay.schedule ?? overnight;
  if (!validMinute(start) || !validMinute(end)) return false;
  if (kind === 'overnight') return stay.departure > stay.arrival;
  if (kind === 'day') return stay.departure === stay.arrival && start < end;
  const hours = duration(stay);
  return Number.isInteger(hours) && hours > 0 && hours <= 24;
}

export function validExpectedArrival(schedule: Schedule | undefined, minutes?: number) {
  return minutes === undefined || (validMinute(minutes) && (schedule?.kind !== 'day' ||
    (minutes >= schedule.start && minutes < schedule.end)));
}

export function matchesRate(rate: Rate, stay: Stay) {
  const schedule = stay.schedule ?? overnight;
  if (schedule.kind !== rate.kind) return false;
  if ('start' in rate) return schedule.start === rate.start && schedule.end === rate.end;
  return rate.kind === 'fixed' ? duration(stay) === rate.hours : duration(stay) >= rate.hours;
}

export function sameSchedule(a: Stay, b: Stay) {
  const first = a.schedule ?? overnight;
  const second = b.schedule ?? overnight;
  return first.kind === second.kind && first.start === second.start && first.end === second.end;
}

export function rateSuffix(rate: Rate) {
  if (rate.kind === 'hourly') return 'hour';
  if (rate.kind === 'fixed') return rate.hours === 1 ? '1 hour' : `${rate.hours} hours`;
  return rate.kind === 'day' ? 'day visit' : 'night';
}

export type ResortPolicy = {
  catalog?: import('./commerce.ts').Catalog;
  terms?: BookingTerms; rules?: PricingRule[];
  start: number; end: number; cleaning: number;
  categories?: import('./catalog.ts').Category[];
  exclusive?: { nightly?: number; day?: { start: number; end: number; guests: number; price: number } };
};
export const defaultPolicy: ResortPolicy = { start: overnight.start, end: overnight.end, cleaning: 0 };

export function resortSchedule(policy: ResortPolicy): Schedule {
  return { kind: 'overnight', start: policy.start, end: policy.end };
}

// Records created before inheritance flags existed may already have custom hours.
export function hasCustomHours(room: AccommodationType) {
  return room.customHours ?? ratesFor(room).some(rate => rate.kind === 'overnight'
    && (rate.start !== overnight.start || rate.end !== overnight.end));
}

export function hasCustomCleaning(room: AccommodationType) {
  return room.customCleaning ?? !!room.cleaning;
}

export function applyPolicy(room: AccommodationType, policy: ResortPolicy): AccommodationType {
  const customHours = hasCustomHours(room);
  const customCleaning = hasCustomCleaning(room);
  return {
    ...room, customHours, customCleaning,
    cleaning: customCleaning ? room.cleaning : policy.cleaning,
    rates: (room.rates ?? ratesFor(room)).map(rate => rate.kind === 'overnight' && !customHours
      ? { ...rate, start: policy.start, end: policy.end } : rate),
  };
}

export const defaultTerms = { version: 1, depositPercent: 50, cutoffHours: 48, minAdvance: 0, maxAdvance: 365, maxNights: 30 };
export type BookingTerms = typeof defaultTerms;
export type PricingRule = {
  name: string; enabled: boolean; percent: number; rooms: string[]; kinds: RateKind[];
} & ({ scope: 'weekday'; days: number[] } | { scope: 'season'; from: string; to: string } | { scope: 'date'; date: string });
export type Charge = { discount?: number; roomId?:string; date: string; name: string; base: number; percent: number; price: number; quantity: number; hours: number };

export function validatePricing(rules: PricingRule[], rooms: readonly AccommodationType[], terms: BookingTerms) {
  if (terms.minAdvance > terms.maxAdvance) return 'Minimum advance exceeds maximum advance.';
  const overlaps = <T>(a: T[], b: T[]) => !a.length || !b.length || a.some(v => b.includes(v));
  for (const [i, rule] of rules.entries()) {
    if (rule.rooms.some(id => !rooms.some(room => room.id === id))) return 'Select an existing accommodation.';
    if (rule.scope === 'season' && rule.from > rule.to) return 'Choose an end date on or after the season start.';
    if (!rule.enabled) continue;
    for (const other of rules.slice(0, i)) {
      if (!other.enabled || !overlaps(rule.rooms, other.rooms) || !overlaps(rule.kinds, other.kinds)) continue;
      if ((rule.scope === 'weekday' && other.scope === 'weekday' && overlaps(rule.days, other.days))
        || (rule.scope === 'date' && other.scope === 'date' && rule.date === other.date)
        || (rule.scope === 'season' && other.scope === 'season' && rule.from <= other.to && other.from <= rule.to))
        return rule.name + ' overlaps ' + other.name + '. Change the dates or targets, or disable one rule.';
    }
  }
}

export function adjustedRate(rules: PricingRule[], room: string, kind: RateKind, date: string, base: number) {
  const weekday = new Date(date).getUTCDay();
  let percent = 0, priority = 0;
  for (const rule of rules) {
    if (!rule.enabled || (rule.rooms.length && !rule.rooms.includes(room)) || (rule.kinds.length && !rule.kinds.includes(kind))) continue;
    const rank = rule.scope === 'date' ? (date === rule.date ? 3 : 0)
      : rule.scope === 'season' ? (date >= rule.from && date <= rule.to ? 2 : 0)
      : rule.days.includes(weekday) ? 1 : 0;
    if (rank > priority) { priority = rank; percent = rule.percent; }
  }
  const scaled = base * (100 + percent);
  return { percent, price: Number.isSafeInteger(scaled) ? Math.max(1, Math.round(scaled / 100)) : Infinity };
}

export function bookingRestriction(stay: Stay, terms: BookingTerms, today?: string) {
  const advance = today && (dayMinute(stay.arrival) - dayMinute(today)) / 1440;
  if (typeof advance === 'number' && (advance < terms.minAdvance || advance > terms.maxAdvance))
    return 'Book between ' + terms.minAdvance + ' and ' + terms.maxAdvance + ' days before arrival.';
  if ((!stay.schedule || stay.schedule.kind === 'overnight') && dayMinute(stay.departure) - dayMinute(stay.arrival) > terms.maxNights * 1440)
    return 'Choose a stay of up to ' + terms.maxNights + ' nights.';
}

export function termsText(t: BookingTerms, manual = false, visit = false) {
  return (manual ? 'Agreed package deposit applies.' : t.depositPercent + '% deposit.') +
    ' Book ' + t.minAdvance + '–' + t.maxAdvance + ' days ahead.' +
    (visit ? '' : ' Maximum ' + t.maxNights + ' nights.') + ' Cancellations within ' + t.cutoffHours + ' hours of arrival require admin review. Refunds are handled manually.';
}
