// Run with node --expose-gc tests/performance/reservations.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';
import { accommodationTypes, addDays, matchesGuest, quoteStay, ratesFor } from '../../supabase/functions/_shared/demo/preview-data.ts';
import { makeConfirmation } from '../../supabase/functions/_shared/demo/communications.ts';
import { staffSnapshot } from '../../supabase/functions/_shared/demo/snapshot.ts';

// Resolve the extensionless imports used by Next, then remove the hook.
const hook = registerHooks({
  resolve(name, context, next) {
    return next(name.endsWith('/preview-data') ? name + '.ts' : name, context);
  },
});
const { weeklyAvailability } = await import('../../apps/operations/src/app/(staff)/calendar/availability-data.ts');
hook.deregister();

assert.ok(global.gc, 'Run Node with --expose-gc to compare retained fixture sizes.');
const startDate = '2028-02-28';
const rooms = accommodationTypes.map(room => ({ ...room, capacity: 4 }));
const rates = new Map(rooms.map(room => {
  const offered = ratesFor(room);
  return [room.id, offered.find(rate => rate.kind === 'overnight') ?? offered.find(rate => rate.kind === 'day')];
}));
const selected = rooms.find(room => rates.get(room.id).kind === 'overnight');
const visits = { arrival: startDate, departure: addDays(startDate, 2) };
const permissions = ['reservations.view', 'guests.view', 'communications.view'];

function fixture(count) {
  const guests = [];
  const reservations = [];
  const communications = [];
  for (let i = 0; i < count; i++) {
    const room = rooms[i % rooms.length];
    // One arrival per type per day. Only overnight rooms occupy two nights.
    const rate = rates.get(room.id);
    const overnight = rate.kind === 'overnight';
    const arrival = addDays(startDate, 6 - Math.floor(i / rooms.length));
    const departure = overnight ? addDays(arrival, 2) : arrival;
    const at = arrival + 'T00:00:00+08:00';
    const reference = 'TEST-' + i;
    const guest = { name: 'Example Guest ' + i, phone: '', email: 'sample' + i + '@example.test' };
    const guestId = 'profile-' + i;
    const actor = 'Test staff';
    guests.push({ ...guest, id: guestId, createdAt: at, updatedAt: at, actor });
    const total = rate.price * (overnight ? 2 : 1);
    const deposit = Math.round(total / 2);
    const booking = {
      reference, guestId, guest, arrival, departure, status: 'confirmed', source: 'staff', partySize: 1,
      schedule: { kind: rate.kind, start: rate.start, end: rate.end },
      units: [{ type: room.id, name: room.name, nightlyPrice: room.nightlyPrice, ratePrice: rate.price }],
      deposits: [{ amount: deposit, paymentReference: reference, at }], deposit, total,
      activity: [{ actor, at, message: 'Reservation created' }],
    };
    reservations.push(booking);
    const message = makeConfirmation(booking, actor, 'automatic', 'attempt-' + i);
    assert.equal(message.status, 'simulated');
    communications.push({ ...message, at });
  }
  return { startDate, rooms, guests, reservations, communications, notifications: [], notes: [] };
}

function median(fn, validate) {
  validate(fn());
  const samples = [];
  for (let i = 0; i < 7; i++) {
    const before = performance.now();
    const result = fn();
    samples.push(performance.now() - before);
    validate(result);
  }
  return Number(samples.sort((a, b) => a - b)[3].toFixed(2));
}

const mib = bytes => Number((bytes / 2 ** 20).toFixed(2));
function run(count) {
  global.gc();
  const baseline = process.memoryUsage().heapUsed;
  const data = fixture(count);
  global.gc();
  const heapMiB = mib(process.memoryUsage().heapUsed - baseline);
  const query = data.guests.at(-1).email;
  const searchMs = median(() => data.guests.filter(g => matchesGuest(g, query)), found => {
    assert.equal(found.length, 1);
    assert.equal(found[0].email, query);
  });
  const quoteMs = median(() => quoteStay(visits, 1, { [selected.id]: 1 }, data.reservations, undefined, undefined, rooms),
    result => assert.equal(result.total, 2 * selected.nightlyPrice));
  const weekMs = median(() => weeklyAvailability(startDate, data.reservations, undefined, rooms), week => {
    assert.equal(week.rows.length, rooms.length);
    for (const row of week.rows) {
      const sellsNights = rates.get(row.type.id).kind === 'overnight';
      assert.equal(row.timedOnly, !sellsNights, row.type.name);
      assert.deepEqual(row.availability, Array(7).fill(sellsNights ? 2 : 0), row.type.name);
    }
  });
  let bytes;
  const encodeMs = median(() => JSON.stringify(staffSnapshot(data, 1, permissions)), json => {
    bytes = Buffer.byteLength(json);
    assert.equal(JSON.parse(json).reservations.length, count);
  });
  return { count, searchMs, quoteMs, weekMs, encodeMs, jsonMiB: mib(bytes), heapMiB };
}

console.log(process.version, process.platform, process.arch, rooms.length, 'room types');
for (const count of [1000, 5000, 10000]) console.log(JSON.stringify(run(count)));
