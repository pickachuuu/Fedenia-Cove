import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableUnits, displayDeparture, quoteStay, validateRates } from '../_shared/demo/preview-data.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { demoRequest } from '../_shared/demo/commands.ts';
import { allowed, applyChange } from './actions.ts';

const today = '2026-12-15';
const tomorrow = '2026-12-16';
const rates = [
  { kind: 'overnight', start: 840, end: 720, price: 240000 },
  { kind: 'day', start: 480, end: 1020, price: 125000 },
  { kind: 'fixed', hours: 6, price: 80000 },
  { kind: 'hourly', hours: 2, price: 15000 },
];
const room = { id: 'suite', name: 'Suite', capacity: 1, occupancy: 2, cleaning: 30, rates, nightlyPrice: 240000 };
const stay = (kind, start, end, departure = today) => ({ arrival: today, departure, schedule: { kind, start, end } });
const day = stay('day', 480, 1020);
const night = { arrival: today, departure: tomorrow };
const price = (visit, bookings = []) => quoteStay(visit, 1, { suite: 1 }, bookings, undefined, undefined, [room]);

test('rates use nights, visits or actual hours and keep the half deposit', () => {
  for (const [visit, amount] of [
    [{ ...night, departure: '2026-12-17' }, 480000], [day, 125000],
    [stay('fixed', 1200, 120, tomorrow), 80000], [stay('hourly', 1380, 120, tomorrow), 45000],
  ]) {
    assert.equal(price(visit).total, amount);
    assert.equal(price(visit).deposit, amount / 2);
  }
  assert.equal(displayDeparture(day), tomorrow);
  assert.equal(displayDeparture(stay('hourly', 1200, 0, tomorrow)), tomorrow);
  assert.equal(quoteStay(night, 1, { suite: 1 }, [], undefined, undefined, [{ ...room, rates: undefined }]).total, 240000);
});

test('reject invalid schedules, minimum violations and unoffered rates', () => {
  for (const visit of [stay('day', 479, 1020), stay('day', 481, 1021), stay('fixed', 0, 300), stay('hourly', 0, 60),
    stay('hourly', 0, 125), stay('hourly', 0, 120, tomorrow), stay('overnight', 840, 720)]) {
    assert.ok(price(visit).error);
  }
  assert.ok(validateRates([rates[0], rates[0]], 0));
  assert.ok(validateRates([{ ...rates[1], end: 1 }], 0));
  assert.ok(quoteStay(night, 1, { suite: 1 }, [], undefined, undefined, [{ ...room, rates: rates.slice(1) }]).error);
});

test('published day packages reject custom intervals and respect legacy reservations', () => {
  const morning = stay('day', 481, 700);
  assert.ok(price(morning).error);
  const bookings = [{ ...morning, units:[{type:'suite', cleaning:30}], status:'confirmed', reference:'AM' }];
  assert.ok(price(day, bookings).error);
  assert.ok(price(stay('hourly', 729, 909), bookings).error);
  assert.equal(price(stay('hourly', 730, 910), bookings).total, 45000);
});

test('all rates, exclusive use, maintenance and cleaning share one pool', () => {
  const booking = { ...day, ...price(day), status: 'pending', reference: 'A' };
  const bookings = [booking];
  assert.ok(price(night, bookings).error);
  assert.ok(price(stay('hourly', 1049, 1169), bookings).error);
  assert.equal(price(stay('hourly', 1050, 1170), bookings).total, 30000);
  assert.ok(price(stay('hourly', 331, 451), bookings).error);
  assert.equal(price(stay('hourly', 330, 450), bookings).total, 30000);
  assert.equal(availableUnits(room, day, bookings, 'A'), 1);
  assert.equal(availableUnits(room, night, bookings, undefined, true), 0);
  assert.equal(availableUnits(room, day, [{ ...booking, status: 'cancelled' }]), 1);
  assert.equal(availableUnits({ ...room, blocks: [{ ...night, units: 1 }] }, day, []), 0);
  assert.ok(quoteStay(night, 1, {}, bookings, undefined, { total: 100000, deposit: 0 }, [room]).error);
  assert.equal(availableUnits({ ...room, capacity: 3 }, day, [{ ...booking, wholeResort: true }]), 0);
});

test('shared command handling retains the agreed price and schedule on guest edits', () => {
  const store = createWorkspace(today, 'resort_admin', false);
  store.setState({ rooms: [room] });
  const draft = { ...day, expectedArrivalMinutes:600, partySize: 1, quantities: { suite: 1 }, guest: { name: 'Guest', email: '', phone: '' } };
  const input = demoRequest.parse({ version: 1, change: { kind: 'create', draft } });
  const { reference } = applyChange(store, input.change);
  assert.ok(reference);
  store.setState({ rooms: [{ ...room, rates: [rates[0]] }] });
  const result = applyChange(store, { kind: 'edit', reference, draft: { ...draft, guest: { ...draft.guest, name: 'New name' } } });
  assert.equal(result.error, undefined);
  const saved = store.getState().reservations[0];
  assert.deepEqual(saved.schedule, day.schedule);
  assert.equal(saved.expectedArrivalMinutes,600);
  assert.equal(saved.total, 125000);
  assert.equal(saved.guest.name, 'New name');
});

test('only admins can change defaults and overrides survive policy changes', () => {
  const store = createWorkspace(today, 'resort_admin', false);
  const policy = { start: 900, end: 660, cleaning: 45 };
  const change = { kind: 'policy', policy };
  assert.equal(allowed(change, 'reservations_staff', ['accommodations.view']), false);
  assert.equal(allowed(change, 'resort_admin', ['accommodations.view']), true);
  assert.equal(demoRequest.safeParse({ version: 1, change: { ...change, policy: { ...policy, start: 1440 } } }).success, false);
  const custom = { ...room, id: 'custom', rates: [{ ...rates[0], start: 960 }, ...rates.slice(1)] };
  store.setState({ rooms: [{ ...room, cleaning: 0 }, custom] });
  const draft = { ...night, quantities: { suite: 1 }, partySize: 1, guest: { name: 'Guest', email: '', phone: '' } };
  const { reference } = applyChange(store, { kind: 'create', draft });
  assert.ok(reference);
  const before = store.getState().reservations[0];
  applyChange(store, change);
  const [standard, special] = store.getState().rooms;
  assert.equal(standard.rates[0].start, 900);
  assert.equal(standard.cleaning, 45);
  assert.deepEqual(standard.rates.slice(1), rates.slice(1));
  assert.equal(special.rates[0].start, 960);
  assert.equal(special.cleaning, 30);
  assert.deepEqual(store.getState().reservations[0], before);
  assert.equal(applyChange(store, { kind: 'edit', reference, draft: { ...draft, partySize: 2 } }).error, undefined);
});

test('minimum stay applies to overnight rooms only', () => {
  const restricted = [{ ...room, minimumNights: 2 }];
  const calculate = visit => quoteStay(visit, 1, { suite: 1 }, [], undefined, undefined, restricted);
  assert.match(calculate(night).error, /at least 2 nights/);
  assert.equal(calculate({ ...night, departure: '2026-12-17' }).total, 480000);
  assert.equal(calculate(day).total, 125000);
});
