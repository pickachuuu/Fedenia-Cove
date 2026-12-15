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
    rates: ratesFor(room).map(rate => rate.kind === 'overnight' && !customHours
      ? { ...rate, start: policy.start, end: policy.end } : rate),
  };
}
