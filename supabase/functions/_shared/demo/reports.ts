import {
  addDays,
  nights,
  dayMinute,
  ratesFor,
  blockStart,
  blockEnd,
  amountReceived,
  readDate,
  remainingBalance,
  depositSummary,
  cancellationReasons,
  type AccommodationType,
  type Reservation,
} from './preview-data.ts';

export const reportBases = ['stay', 'arrival', 'created', 'payment', 'cancelled'] as const;
export type Basis = (typeof reportBases)[number];
export const basisLabels: Record<Basis, string> = {
  stay: 'Stay date',
  arrival: 'Arrival date',
  created: 'Booking date',
  payment: 'Payment date',
  cancelled: 'Cancellation date',
};
export type Filters = { from: string; to: string; room: string; source: string; status: string; basis?: Basis };
type Row = Record<string, string | number>;
const localTime = (at: string) => new Date(Date.parse(at) + 28800000).toISOString().slice(0, 19).replace('T', ' ');
const localDate = (at: string) => localTime(at).slice(0, 10);
const pesos = (n: number) => (n / 100).toFixed(2);
export function validFilters(f: Filters) {
  return (
    (f.basis === undefined || reportBases.includes(f.basis)) &&
    !!readDate(f.from) &&
    !!readDate(f.to) &&
    f.from <= f.to &&
    dayMinute(f.to) - dayMinute(f.from) <= 365 * 1440
  );
}

const capacity = () => ({ occupied: 0, sellable: 0, revenue: 0, incomplete: false });
type Capacity = ReturnType<typeof capacity>;
function indicators(s: Capacity) {
  return {
    Occupancy: s.sellable ? ((100 * s.occupied) / s.sellable).toFixed(1) + '%' : 'Unavailable',
    'Occupied nights': s.occupied,
    'Sellable nights': s.sellable,
    'Room revenue PHP': s.incomplete ? 'Unavailable' : pesos(s.revenue),
    'ADR PHP': !s.incomplete && s.occupied ? pesos(s.revenue / s.occupied) : 'Unavailable',
    'RevPAR PHP': !s.incomplete && s.sellable ? pesos(s.revenue / s.sellable) : 'Unavailable',
  };
}

// Use historical prices only. Older flat-rate stays can be reconstructed when the total reconciles exactly.
function nightlyRates(r: Reservation) {
  const amounts = new Map<string, number>();
  if (r.wholeResort) return amounts;
  const adjustments = r.adjustments ?? [];
  if (r.charges?.length) {
    let total = 0;
    for (const c of r.charges) {
      if (!c.roomId) return new Map<string, number>();
      const key = c.roomId + '/' + c.date;
      const net = c.price * c.hours * c.quantity - (c.discount ?? 0);
      amounts.set(key, (amounts.get(key) ?? 0) + net);
      total += net;
    }
    const extras = adjustments.reduce((sum, a) => sum + Math.max(0, a.total), 0);
    if (total + extras !== r.total) amounts.clear();
  } else if (!adjustments.length && r.units.reduce((sum, u) => sum + u.nightlyPrice, 0) * nights(r) === r.total) {
    for (const u of r.units) amounts.set(u.type, (amounts.get(u.type) ?? 0) + u.nightlyPrice);
  }
  return amounts;
}

function stayReport(rooms: AccommodationType[], selected: Reservation[], f: Filters) {
  const days = new Map<string, Capacity>();
  for (let date = f.from; date <= f.to; date = addDays(date, 1)) days.set(date, capacity());
  const spaces = new Map<string, Capacity & { name: string; count: number }>();
  for (const room of rooms) {
    if (f.room && f.room !== room.id) continue;
    const rate = ratesFor(room).find((v) => v.kind === 'overnight');
    if (room.facility || rate?.kind !== 'overnight') continue;
    const space = { ...capacity(), name: room.name, count: 0 };
    spaces.set(room.id, space);
    for (const [date, day] of days) {
      const start = dayMinute(date) + rate.start,
        end = dayMinute(date) + 1440 + rate.end;
      const blocks = (room.blocks ?? []).filter((b) => blockStart(b) < end && blockEnd(b) > start);
      const closed =
        new Set(blocks.flatMap((b) => (b.unitId ? [b.unitId] : []))).size +
        blocks.reduce((n, b) => n + (b.unitId ? 0 : b.units), 0);
      const available = Math.max(0, room.capacity - closed);
      space.sellable += available;
      day.sellable += available;
    }
  }
  let unallocated = 0;
  for (const r of selected) {
    if (r.status !== 'confirmed' || (r.schedule && r.schedule.kind !== 'overnight')) continue;
    const rates = nightlyRates(r);
    let missing = false;
    const counts = new Map<string, number>();
    for (const u of r.units) counts.set(u.type, (counts.get(u.type) ?? 0) + 1);
    for (const [id, count] of counts) {
      const space = spaces.get(id);
      if (!space) continue;
      space.count++;
      for (
        let date = r.arrival < f.from ? f.from : r.arrival;
        date < r.departure && date <= f.to;
        date = addDays(date, 1)
      ) {
        const day = days.get(date)!;
        const amount = rates.get(id + '/' + date) ?? rates.get(id);
        day.occupied += count;
        space.occupied += count;
        if (amount === undefined) missing = day.incomplete = space.incomplete = true;
        else {
          day.revenue += amount;
          space.revenue += amount;
        }
      }
    }
    if (missing) unallocated++;
  }
  const total = capacity();
  for (const day of days.values()) {
    total.occupied += day.occupied;
    total.sellable += day.sellable;
    total.revenue += day.revenue;
    total.incomplete ||= day.incomplete;
  }
  return {
    unallocated,
    summary: indicators(total),
    occupancy: Array.from(days, ([date, d]) => ({ Date: date, ...indicators(d) })),
    performance: Array.from(spaces.values(), (s) => ({ Space: s.name, Bookings: s.count, ...indicators(s) })),
  };
}

export function report(rooms: AccommodationType[], bookings: Reservation[], f: Filters) {
  if (!validFilters(f)) throw Error('Check report filters.');
  const basis = f.basis ?? 'stay';
  const range = (date: string) => date >= f.from && date <= f.to;
  const records: Row[] = [],
    transactions: Row[] = [],
    cancellations: Row[] = [];
  const selected: Reservation[] = [];
  const trends = new Map<string, { staff: number; website: number; lead: number }>();
  let booked = 0,
    received = 0,
    refunds = 0,
    balance = 0,
    excess = 0,
    confirmed = 0,
    website = 0,
    noshow = 0,
    visits = 0,
    nightsBooked = 0,
    discounts = 0,
    extras = 0,
    redemptions = 0,
    missing = 0,
    missingCancellation = 0,
    leadDays = 0,
    dated = 0,
    expired = 0;
  for (const r of bookings) {
    if (
      (f.room && !r.units.some((u) => u.type === f.room)) ||
      (f.source && f.source !== r.source) ||
      (f.status && f.status !== r.status)
    )
      continue;
    const createdAt = r.createdAt ?? r.activity?.find((a) => a.message === 'Reservation created')?.at;
    const created = createdAt ? localDate(createdAt) : '';
    const cancelledAt =
      r.status === 'cancelled' ? r.activity?.find((a) => a.message === 'Reservation cancelled')?.at : undefined;
    const cancelled = cancelledAt ? localDate(cancelledAt) : '';
    const overnight = !r.schedule || r.schedule.kind === 'overnight';
    const payments = r.deposits.filter((p) => range(localDate(p.at)));
    if (basis === 'created' && !created) missing++;
    if (basis === 'cancelled' && r.status === 'cancelled' && !cancelled) missingCancellation++;
    const matches = {
      stay: overnight ? r.arrival <= f.to && r.departure > f.from : range(r.arrival),
      arrival: range(r.arrival),
      created: range(created),
      payment: payments.length > 0,
      cancelled: range(cancelled),
    };
    if (!matches[basis]) continue;
    selected.push(r);
    const lead = created ? (dayMinute(r.arrival) - dayMinute(created)) / 1440 : undefined;
    if (lead !== undefined) {
      const t = trends.get(created) ?? { staff: 0, website: 0, lead: 0 };
      t[r.source]++;
      t.lead += lead;
      leadDays += lead;
      dated++;
      trends.set(created, t);
    } else missing++;
    let collected = 0,
      refunded = 0;
    for (const p of payments) {
      if (p.amount < 0) refunded -= p.amount;
      else collected += p.amount;
      transactions.push({
        Reference: r.reference,
        'Recorded (Manila)': localTime(p.at),
        Type: p.amount < 0 ? 'Refund' : 'Collection',
        'Amount PHP': pesos(Math.abs(p.amount)),
        Source: r.source,
        Status: r.status,
      });
    }
    received += collected;
    refunds += refunded;
    const paid = amountReceived(r),
      due = remainingBalance(r),
      depositDue = depositSummary(r).due;
    const over = due === null ? 0 : Math.max(0, paid - r.total);
    const length = overnight ? nights(r) : 0;
    const reason =
      cancellationReasons.find((item) => item === r.cancellationReason) ??
      (r.requests?.some((q) => q.type === 'cancel' && q.status === 'approved') ? 'Guest request' : 'Unspecified');
    if (r.source === 'website') website++;
    if (r.status === 'expired') expired++;
    if (r.status === 'cancelled')
      cancellations.push({
        Reference: r.reference,
        Cancelled: cancelled || 'Unknown',
        Reason: reason,
        Arrival: r.arrival,
        Departure: r.departure,
        Source: r.source,
        'Net paid PHP': pesos(paid),
      });
    if (r.status === 'no_show') noshow++;
    if (r.status === 'confirmed') {
      confirmed++;
      booked += r.total;
      balance += due ?? 0;
      excess += over;
      if (overnight) nightsBooked += length;
      else visits++;
      for (const a of r.adjustments ?? []) {
        if (a.total < 0) {
          discounts -= a.total;
          redemptions++;
        } else if (a.kind === 'addon') extras += a.total;
      }
    }
    records.push({
      Reference: r.reference,
      Source: r.source,
      Status: r.status,
      Created: created || 'Unknown',
      Arrival: r.arrival,
      Departure: r.departure,
      Type: r.schedule?.kind ?? 'overnight',
      Accommodation: r.wholeResort ? 'Entire resort' : r.units.map((u) => u.name).join(', '),
      Guests: r.partySize,
      Rooms: r.units.filter((u) => !rooms.find((room) => room.id === u.type)?.facility).length,
      Nights: length,
      'Lead days': lead ?? 'Unknown',
      'Total PHP': pesos(r.total),
      'Deposit required PHP': pesos(r.deposit),
      'Deposit due PHP': depositDue === null ? '' : pesos(depositDue),
      'Net paid PHP': pesos(paid),
      'Payment status': due === null ? 'Closed' : over ? 'Overpaid' : !due ? 'Paid' : paid ? 'Partial' : 'Unpaid',
      'Collected in period PHP': pesos(collected),
      'Refunded in period PHP': pesos(refunded),
      'Balance PHP': due === null ? '' : pesos(due),
      'Overpayment PHP': pesos(over),
    });
  }
  const stay = basis === 'stay' ? stayReport(rooms, selected, f) : undefined;
  const count = records.length;
  const metrics: Row = {
    ...stay?.summary,
    Reservations: count,
    Website: website,
    Staff: count - website,
    Confirmed: confirmed,
    'Timed visits': visits,
    'Average nights': confirmed > visits ? (nightsBooked / (confirmed - visits)).toFixed(1) : '—',
    'Average lead days': dated ? (leadDays / dated).toFixed(1) : '—',
    Cancellations: cancellations.length,
    ...(basis !== 'cancelled' && !f.status
      ? {
          'Cancellation rate':
            count > expired ? ((100 * cancellations.length) / (count - expired)).toFixed(1) + '%' : '—',
        }
      : {}),
    'No-shows': noshow,
    'Booked PHP': pesos(booked),
    'Collected PHP': pesos(received),
    'Refunded PHP': pesos(refunds),
    'Net receipts PHP': pesos(received - refunds),
    'Outstanding PHP': pesos(balance),
    'Overpayments PHP': pesos(excess),
    'Add-ons PHP': pesos(extras),
    'Discounts PHP': pesos(discounts),
    'Promo redemptions': redemptions,
  };
  const daily = Array.from(trends)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, t]) => ({
      Date: date,
      Bookings: t.staff + t.website,
      Website: t.website,
      Staff: t.staff,
      'Average lead days': (t.lead / (t.staff + t.website)).toFixed(1),
    }));
  transactions.sort((a, b) => String(a['Recorded (Manila)']).localeCompare(String(b['Recorded (Manila)'])));
  return {
    basis,
    metrics,
    daily,
    performance: stay?.performance ?? [],
    occupancy: stay?.occupancy ?? [],
    transactions,
    cancellations,
    records,
    missing,
    missingCancellation,
    unallocated: stay?.unallocated ?? 0,
  };
}

export function csv(rows: Row[]) {
  const field = (value: string | number) => {
    const text = String(value);
    if (/^-?\d+(?:\.\d+)?$/.test(text)) return '"' + text + '"';
    return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  return rows.length
    ? [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((row) => row.map(field).join(',')).join('\r\n')
    : '';
}
