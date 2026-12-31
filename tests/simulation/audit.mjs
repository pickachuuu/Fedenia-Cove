import { report } from '../../supabase/functions/_shared/demo/reports.ts';

// Deliberately independent of quoteStay, freeUnits and the application's balance helpers.
// This oracle covers the specific fixed rates, promotions and add-ons of the simulation.
const day = 86400000;
const dateAt = (start, i) => new Date(Date.parse(start) + i * day).toISOString().slice(0, 10);
const stamp = (date, minute) => Date.parse(date) / 60000 + minute;
const civil = (at) => Math.floor(Date.parse(at) / 60000) + 480;
const manila = (at) => new Date(Date.parse(at) + 28800000).toISOString().slice(0, 10);
const round = (base, percent) => Math.floor((base * percent + 50) / 100);

export function price(contract) {
  const { arrival, departure, quantity, nightly, party, breakfast, promo } = contract;
  const nights = (Date.parse(departure) - Date.parse(arrival)) / day;
  let rooms = nights ? 0 : nightly * quantity;
  const nightlyRevenue = [];
  for (let i = 0; i < nights; i++) {
    const date = dateAt(arrival, i);
    const holiday = ['01-01', '12-24', '12-25', '12-31'].includes(date.slice(5));
    const fridayOrSaturday = [5, 6].includes(new Date(date).getUTCDay());
    const gross = quantity * round(nightly, holiday ? 125 : fridayOrSaturday ? 115 : 100);
    rooms += gross;
    nightlyRevenue.push({ date, net: gross - (promo ? round(gross, 10) : 0) });
  }
  const discount = promo ? round(rooms, 10) : 0;
  const total = rooms - discount + (breakfast ? party * 35000 * Math.max(nights, 1) : 0);
  return { total, deposit: Math.ceil(total / 2), nightlyRevenue };
}

function interval(r, buffer) {
  const start = stamp(r.arrival, r.schedule.start),
    end = stamp(r.departure, r.schedule.end);
  return {
    start: r.checkedInAt ? Math.min(start, civil(r.checkedInAt)) : start,
    end: (r.checkedOutAt ? Math.max(end, civil(r.checkedOutAt)) : end) + buffer,
    label: r.reference,
  };
}
const live = (r) => r.status === 'confirmed' || r.status === 'pending';
function closure(b) {
  return {
    start: stamp(b.arrival, b.startMinute ?? 0),
    end: stamp(b.departure, b.endMinute ?? 0),
    label: b.reason,
  };
}

export function freeCount(room, stay, reservations) {
  const wanted = interval(stay, room.cleaning);
  const intersects = (span) => span.start < wanted.end && wanted.start < span.end;
  const blocked = new Set();
  for (const b of room.blocks ?? []) if (intersects(closure(b))) blocked.add(b.unitId);
  for (const r of reservations)
    if (live(r)) {
      for (const u of r.units)
        if (u.type === room.id && intersects(interval(r, u.cleaning))) blocked.add(u.assignment.unitId);
    }
  return room.capacity - blocked.size;
}

export function audit({ rooms, reservations, expected, start, days, messages, activity, journal }) {
  const issues = [];
  const check = (ok, ref, reason) => {
    if (!ok) issues.push(ref + ' · ' + reason);
  };
  const seen = new Set(),
    receipts = new Set(),
    spans = new Map();
  const byRoom = new Map(rooms.map((room) => [room.id, room]));
  const rows = new Map(expected.map((c) => [c.reference, c]));
  const confirmations = new Map();
  for (const m of messages) {
    check(
      rows.has(m.reference) && m.status === 'simulated',
      m.reference,
      'Unexpected message or delivery failure',
    );
    if (m.kind === 'confirmation') confirmations.set(m.reference, (confirmations.get(m.reference) ?? 0) + 1);
  }
  check(rows.size === expected.length, 'Ledger', 'Duplicate contract');
  const attempts = journal.filter((e) => e.kind === 'created' || e.kind === 'unavailable');
  check(
    attempts.every((event, i) => event.sequence === i + 1),
    'Journal',
    'Missing or duplicate attempt',
  );
  check(activity.length === days, 'Journal', 'Missing day');
  const outcomes = {
    unavailable: 'unavailable',
    expired: 'expired',
    retries: 'retry',
    declines: 'declined',
    cancelled: 'cancel',
    checkIns: 'check-in',
    checkOuts: 'departed',
    noShows: 'no-show',
    extensions: 'extend',
    closures: 'closure',
  };
  for (const [i, row] of activity.entries()) {
    const onDay = journal.filter((e) => e.day === i + 1);
    const count = (kind) => onDay.filter((e) => e.kind === kind).length;
    check(
      row.date === dateAt(start, i) &&
        row.attempts === count('created') + count('unavailable') &&
        row.attempts === row.confirmed + row.expired + row.unavailable,
      row.date,
      'Attempt totals differ',
    );
    for (const [key, kind] of Object.entries(outcomes)) {
      check(row[key] === count(kind), row.date, key + ' differs from event log');
    }
  }
  check(
    attempts.filter((e) => e.kind === 'created').length === expected.length,
    'Journal',
    'Contract count differs',
  );
  for (const room of rooms) {
    check(room.physical.length === room.capacity, room.name, 'Capacity differs from physical units');
    for (const u of room.physical) {
      check(!spans.has(u.id), room.name, 'Duplicate physical unit');
      spans.set(u.id, []);
    }
    for (const b of room.blocks ?? []) {
      check(
        room.physical.some((u) => u.id === b.unitId),
        room.name,
        'Unknown closure unit',
      );
      spans.get(b.unitId)?.push(closure(b));
    }
  }
  const daily = Array.from({ length: days }, (_, i) => {
    const date = dateAt(start, i);
    // Count each physical overnight unit once, excluding closures through next noon.
    const sellable = rooms
      .filter((r) => r.rates.some((rate) => rate.kind === 'overnight'))
      .reduce(
        (sum, r) =>
          sum +
          r.physical.filter(
            (u) =>
              !(r.blocks ?? []).some(
                (b) =>
                  b.unitId === u.id && closure(b).start < stamp(date, 2160) && closure(b).end > stamp(date, 840),
              ),
          ).length,
        0,
      );
    return { date, collected: 0, refunded: 0, sellable, occupied: 0, roomRevenue: 0 };
  });
  const byDate = new Map(daily.map((row) => [row.date, row]));
  const totals = { booked: 0, collected: 0, refunded: 0, outstanding: 0 };
  for (const c of expected) {
    check(
      (confirmations.get(c.reference) ?? 0) === (c.status === 'expired' ? 0 : 1),
      c.reference,
      'Wrong confirmation count',
    );
    let paid = 0;
    for (const entry of c.entries) {
      paid += entry.amount;
      const field = entry.amount > 0 ? 'collected' : 'refunded';
      totals[field] += Math.abs(entry.amount);
      const row = byDate.get(entry.date);
      if (row) row[field] += Math.abs(entry.amount);
      else issues.push(c.reference + ' · Out-of-range ledger entry');
    }
    if (c.status === 'confirmed') {
      const { total, nightlyRevenue } = price(c);
      for (const { date, net } of nightlyRevenue) {
        const row = byDate.get(date);
        if (row) {
          row.occupied += c.quantity;
          row.roomRevenue += net;
        }
      }
      totals.booked += total;
      totals.outstanding += total - paid;
      check(paid >= 0 && paid <= total, c.reference, 'Invalid credit');
      if (c.departed) check(total === paid, c.reference, 'Unsettled checkout');
    }
  }
  const actual = new Map();
  for (const r of reservations) {
    const ref = r.reference,
      c = rows.get(ref);
    check(!seen.has(ref), ref, 'Duplicate booking');
    seen.add(ref);
    if (!c) {
      issues.push(ref + ' · No matching contract');
      continue;
    }
    const { total, deposit } = price(c);
    check(r.total === total && r.deposit === deposit, ref, 'Total or deposit differs from expected price');
    check(r.status === c.status && r.source === c.source, ref, 'Status or channel mismatch');
    check(
      ['email', 'phone', 'name'].every((key) => r.guest[key] === c.guest[key]),
      ref,
      'Guest details differ',
    );
    check(!!r.checkedInAt === !!c.arrived && !!r.checkedOutAt === !!c.departed, ref, 'Stay lifecycle mismatch');
    check(
      r.arrival === c.arrival &&
        r.departure === c.departure &&
        r.partySize === c.party &&
        r.schedule.start === c.schedule.start &&
        r.schedule.end === c.schedule.end &&
        r.schedule.kind === c.schedule.kind,
      ref,
      'Stay mismatch',
    );
    const room = byRoom.get(c.roomId);
    check(
      room && r.partySize <= room.occupancy * c.quantity && r.units.length === c.quantity,
      ref,
      'Capacity or quantity mismatch',
    );
    for (const u of r.units) {
      const id = u.assignment?.unitId;
      check(
        u.type === c.roomId && room?.physical.some((x) => x.id === id) && u.cleaning === room?.cleaning,
        ref,
        'Invalid assignment',
      );
      if (live(r)) spans.get(id)?.push(interval(r, room?.cleaning ?? 0));
    }
    check(c.entries.length === r.deposits.length, ref, 'Receipt count differs');
    for (const p of r.deposits) {
      const key = p.paymentReference.trim().toLowerCase(),
        date = manila(p.at);
      check(key && !receipts.has(key), ref, 'Duplicate or blank receipt');
      receipts.add(key);
      check(
        c.entries.some((e) => e.reference === p.paymentReference && e.amount === p.amount && e.date === date),
        ref,
        'Unexpected ledger entry',
      );
      const row = actual.get(date) ?? { collected: 0, refunded: 0 };
      row[p.amount > 0 ? 'collected' : 'refunded'] += Math.abs(p.amount);
      actual.set(date, row);
    }
  }
  for (const ref of rows.keys()) check(seen.has(ref), ref, 'Missing reservation');
  for (const [unit, list] of spans) {
    list.sort((a, b) => a.start - b.start);
    let last;
    for (const span of list) {
      if (last && last.end > span.start)
        issues.push(unit + ' · Overlap including cleaning: ' + last.label + ' / ' + span.label);
      if (!last || span.end > last.end) last = span;
    }
  }
  for (const row of daily)
    for (const key of ['collected', 'refunded'])
      check(row[key] === (actual.get(row.date)?.[key] ?? 0), row.date, key + ' differs from ledger');
  const filters = { from: start, to: dateAt(start, days - 1), source: '', room: '', status: '' };
  const { metrics } = report(rooms, reservations, { basis: 'created', ...filters });
  const { occupancy } = report(rooms, reservations, { basis: 'stay', ...filters });
  for (const [i, row] of daily.entries()) {
    const actualDay = occupancy[i];
    check(
      row.occupied <= row.sellable &&
        actualDay?.Date === row.date &&
        actualDay['Occupied nights'] === row.occupied &&
        actualDay['Sellable nights'] === row.sellable,
      row.date,
      'Occupancy differs from expected inventory',
    );
    check(
      actualDay?.['Room revenue PHP'] === (row.roomRevenue / 100).toFixed(2),
      row.date,
      'Nightly room revenue differs',
    );
  }
  for (const [key, value] of Object.entries({ ...totals, 'net receipts': totals.collected - totals.refunded })) {
    const label = key[0].toUpperCase() + key.slice(1) + ' PHP';
    check(
      metrics[label] === (value / 100).toFixed(2),
      'Operations report',
      label + ' disagrees with expected ledger',
    );
  }
  return { issues, totals, daily };
}
