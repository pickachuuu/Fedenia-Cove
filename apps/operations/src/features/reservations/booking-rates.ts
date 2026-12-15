import { addDays, duration, formatArrivalTime, overnight, rateLabels, ratesFor, rateSuffix, readDate, readTime, validSchedule,
  type ResortPolicy, type AccommodationType, type Rate, type Reservation, type Stay } from './preview-data';

export function planKey(rate: Rate) {
  if ('start' in rate) return rateLabels[rate.kind] + ' · ' + formatArrivalTime(rate.start) + ' – ' + formatArrivalTime(rate.end);
  return rate.kind === 'fixed' ? 'Fixed · ' + rateSuffix(rate) : 'Hourly';
}

export function bookingPlans(rooms: AccommodationType[], policy: ResortPolicy, reservation?: Reservation) {
  const choices = new Map<string, Rate>();
  function priority(rate: Rate) {
    if (rate.kind !== 'overnight') return 2;
    return rate.start === policy.start && rate.end === policy.end ? 0 : 1;
  }
  const rates = rooms.flatMap(ratesFor).sort((a, b) => priority(a) - priority(b));
  for (const rate of rates) choices.set(planKey(rate), rate);
  const schedule = reservation?.schedule ?? overnight;
  const saved: Rate = reservation && (schedule.kind === 'fixed' || schedule.kind === 'hourly')
    ? { kind: schedule.kind, hours: duration(reservation), price: 0 } : { kind: schedule.kind === 'day' ? 'day' : 'overnight', start: schedule.start, end: schedule.end, price: 0 };
  if (!choices.size || (reservation && !reservation.wholeResort && !choices.has(planKey(saved)))) choices.set(planKey(saved), saved);
  return { choices, initial: reservation && !reservation.wholeResort ? planKey(saved) : planKey([...choices.values()][0]) };
}

export function visitStay(plan: Rate, date: string, time: string, hours: string): Stay | null {
  if (!readDate(date)) return null;
  const start = 'start' in plan ? plan.start : readTime(time);
  const end = 'end' in plan ? plan.end : start + 60 * (plan.kind === 'fixed' ? plan.hours : Number(hours));
  if (!Number.isInteger(end) || end <= start || end > start + 1440) return null;
  const stay = { arrival: date, departure: end >= 1440 ? addDays(date, 1) : date,
    schedule: { kind: plan.kind, start, end: end % 1440 } };
  return validSchedule(stay) ? stay : null;
}
