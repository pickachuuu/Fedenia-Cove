import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRequest } from '../_shared/demo/commands.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import {
  addDays, availableUnits, depositSummary, peakCommitments, quoteStay, remainingBalance, refundableAmount,
} from '../_shared/demo/preview-data.ts';
import { applyChange } from './actions.ts';

const day = '2028-02-28';
const suite = { id: 'suite', name: 'Suite', occupancy: 2, capacity: 1, nightlyPrice: 400_000 };
const draft = {
  arrival: day, departure: addDays(day, 2), partySize: 2, quantities: { suite: 1 },
  guest: { name: 'Test guest', email: 'guest@example.test', phone: '' },
};

function fixture() {
  const store = createWorkspace(day, 'Test staff', false);
  store.setState({ rooms: [suite, { ...suite, id: 'villa', name: 'Villa' }] });
  function run(change) {
    const parsed = demoRequest.parse({ version: 1, change });
    return applyChange(store, parsed.change);
  }
  function create(overrides = {}) {
    const { reference, error } = run({ kind: 'create', draft: { ...draft, ...overrides } });
    assert.ok(reference, error);
    const act = (kind, fields) => run({ kind, reference, ...fields });
    const pay = (amount, receipt = 'test-001') => act('payment', { payment: { amount, reference: receipt } });
    const current = () => store.getState().reservations.find(row => row.reference === reference);
    return { act, pay, current, reference };
  }
  return { run, create, state: store.getState };
}

function interval(start, end) {
  return {
    arrival: addDays(day, Math.floor(start / 24)), departure: addDays(day, Math.floor(end / 24)),
    schedule: { kind: 'hourly', start: (start % 24) * 60, end: (end % 24) * 60 },
  };
}

test('500 seeded inventory sweeps agree with direct hourly occupancy counts', () => {
  // All endpoints and buffers in these fixtures fall on the hour.
  let seed = 44;
  const random = n => {
    seed = seed * 16807 % 2147483647;
    return Math.floor(seed * n / 2147483647);
  };
  for (let trial = 0; trial < 500; trial++) {
    const buffer = random(4);
    const room = { ...suite, capacity: 4, cleaning: buffer * 60, blocks: [] };
    const bookings = [];
    const hours = Array(80).fill(0);
    const ignore = String(random(9));
    for (let i = 0; i < 8; i++) {
      const start = random(48);
      const end = start + 1 + random(19);
      const count = 1 + random(3);
      const status = ['confirmed', 'pending', 'expired', 'cancelled', 'no_show'][random(5)];
      const exclusive = random(8) === 0;
      const cleaning = random(3);
      const units = Array.from({ length: count }, () => ({ type: room.id, cleaning: cleaning * 60 }));
      bookings.push({ ...interval(start, end), reference: String(i), status, wholeResort: exclusive, units });
      if (String(i) !== ignore && ['pending', 'confirmed'].includes(status)) {
        for (let h = start; h < end + cleaning; h++) hours[h] += exclusive ? room.capacity : count;
      }
    }
    if (random(2)) {
      room.blocks.push({ arrival: addDays(day, 1), departure: addDays(day, 2), units: 1 });
      for (let h = 24; h < 48; h++) hours[h]++;
    }
    const start = random(30);
    const end = start + 1 + random(16);
    const expected = Math.max(...hours.slice(start, end + buffer));
    const stay = interval(start, end);
    assert.equal(peakCommitments(room, stay, bookings, ignore), expected, 'peak at trial ' + trial);
    assert.equal(availableUnits(room, stay, bookings, ignore), Math.max(0, room.capacity - expected), 'available at trial ' + trial);
  }
});

test('hourly pricing handles midnight, 24 hours, invalid durations and odd centavos', () => {
  const hourly = { ...suite, rates: [{ kind: 'hourly', hours: 1, price: 10_001 }] };
  const price = visit => quoteStay(visit, 1, { suite: 1 }, [], undefined, undefined, [hourly]);
  assert.equal(price(interval(23, 24)).deposit, 5_001);
  assert.equal(price(interval(23, 47)).total, 240_024);
  for (const end of [23, 23.5, 47.5, 48]) assert.ok(price(interval(23, end)).error);
  assert.ok(quoteStay(draft, 1, draft.quantities, [], undefined, undefined,
    [{ ...suite, nightlyPrice: Number.MAX_SAFE_INTEGER }]).error);
});

test('rejected past, invalid date, unknown inventory and overcapacity requests leave no records', () => {
  const { run, state } = fixture();
  for (const patch of [{ arrival: '2028-02-27' }, { partySize: 3 }, { quantities: { missing: 1 } }, { quantities: {} }]) {
    assert.ok(run({ kind: 'create', draft: { ...draft, ...patch } }).error);
  }
  assert.equal(demoRequest.safeParse({ version: 1, change: { kind: 'create', draft: { ...draft, arrival: '2028-02-30' } } }).success, false);
  for (const key of ['reservations', 'guests', 'communications', 'notifications']) assert.equal(state()[key].length, 0);
});

test('last-unit rejection is atomic across rooms, cancellation frees inventory, no duplicate cancellation', () => {
  const { create, state, run } = fixture();
  const first = create();
  const both = { ...draft, quantities: { villa: 1, suite: 1 }, separateGuest: true };
  assert.match(run({ kind: 'create', draft: both }).error, /Only 0/);
  assert.equal(state().reservations.length, 1);
  assert.equal(state().guests.length, 1);
  assert.equal(availableUnits(state().rooms[1], draft, state().reservations), 1);
  assert.equal(first.act('cancel').error, undefined);
  assert.ok(first.act('cancel').error);
  assert.ok(first.pay(1).error);
  assert.equal(state().communications.filter(m => m.kind === 'cancellation').length, 1);
  assert.equal(create(both).current().units.length, 2);
});

test('deposits confirm exactly at threshold, reject duplicates and overpayments, and settle at checkout', () => {
  const { create, state } = fixture();
  const { current, act, pay } = create();
  assert.ok(act('check-in').error);
  assert.equal(pay(399_999).error, undefined);
  assert.equal(current().status, 'pending');
  assert.equal(depositSummary(current()).due, 1);
  assert.match(pay(1, ' TEST-001 ').error, /already/);
  assert.ok(pay(400_002, 'over').error);
  assert.equal(pay(1, 'threshold').error, undefined);
  assert.equal(current().status, 'confirmed');
  assert.equal(state().communications.filter(m => m.kind === 'confirmation').length, 1);
  assert.equal(act('check-in').error, undefined);
  assert.ok(act('check-in').error);
  assert.ok(act('cancel').error);
  assert.ok(act('check-out', { payment: { reference: 'wrong', amount: 399_999 } }).error);
  assert.equal(current().checkedOutAt, undefined);
  assert.equal(remainingBalance(current()), 400_000);
  assert.equal(act('check-out', { payment: { reference: 'final', amount: 400_000 } }).error, undefined);
  assert.equal(remainingBalance(current()), 0);
  assert.ok(current().checkedOutAt);
  assert.ok(act('check-out').error);
  assert.ok(pay(1, 'after').error);
  assert.equal(current().deposits.length, 3);
});

test('no-show and undo check-in release the right actions without sending cancellation mail', () => {
  const { create, state } = fixture();
  const { act, pay, current } = create();
  assert.equal(pay(400_000).error, undefined);
  assert.equal(act('check-in').error, undefined);
  assert.ok(act('no-show').error);
  assert.equal(act('undo-check-in').error, undefined);
  assert.equal(act('no-show').error, undefined);
  assert.equal(current().status, 'no_show');
  assert.equal(availableUnits(suite, draft, state().reservations), 1);
  assert.ok(act('cancel').error);
  assert.equal(state().communications.filter(m => m.kind === 'cancellation').length, 0);
});

test('whole-resort hold blocks inventory until the deadline and rejects late payment', t => {
  const start = Date.parse(day + 'T00:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const { create, state } = fixture();
  const holdUntil = new Date(start + 60_000).toISOString();
  const { current, pay } = create({ quantities: {}, wholeResort: { total: 900_000, deposit: 450_000, holdUntil } });
  t.mock.timers.tick(59_999);
  state().expireHolds();
  assert.equal(availableUnits(suite, draft, state().reservations), 0);
  t.mock.timers.tick(1);
  assert.ok(pay(450_000).error);
  assert.equal(current().status, 'expired');
  assert.equal(current().deposits.length, 0);
  assert.equal(availableUnits(suite, draft, state().reservations), 1);
  const count = state().notifications.length;
  state().expireHolds();
  assert.equal(state().notifications.length, count);
});

test('a deposit paid before expiry clears the hold and prevents subsequent expiration', t => {
  const start = Date.parse(day + 'T00:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const { create, state } = fixture();
  const holdUntil = new Date(start + 60_000).toISOString();
  const { current, pay } = create({ quantities: {}, wholeResort: { total: 900_000, deposit: 450_000, holdUntil } });
  t.mock.timers.tick(59_999);
  assert.equal(pay(450_000).error, undefined);
  t.mock.timers.tick(1);
  state().expireHolds();
  assert.equal(current().status, 'confirmed');
  assert.equal(current().holdUntil, undefined);
  assert.equal(availableUnits(suite, draft, state().reservations), 0);
});

test('shortening a regular stay confirms it when the revised deposit is covered', () => {
  const { create, state } = fixture();
  const { act, pay, current } = create();
  assert.equal(pay(200_000).error, undefined);
  assert.equal(act('edit', { draft: { ...draft, departure: addDays(day, 1) } }).error, undefined);
  assert.equal(depositSummary(current()).due, 0);
  assert.equal(current().status, 'confirmed');
  assert.equal(act('edit', { draft: { ...draft, departure: addDays(day, 1) } }).error, undefined);
  assert.equal(state().communications.filter(m => m.kind === 'confirmation').length, 1);
});

test('the command handler rejects check-in before arrival', () => {
  const { create } = fixture();
  const { act, pay } = create({ arrival: addDays(day, 1), departure: addDays(day, 3) });
  assert.equal(pay(400_000).error, undefined);
  assert.ok(act('check-in').error, 'Early check-in accepted');
  assert.ok(act('check-out').error);
  assert.equal(act('edit', { draft }).error, undefined);
  assert.equal(act('check-in').error, undefined);
  assert.ok(act('edit', { draft: { ...draft, arrival: addDays(day, 1) } }).error);
  assert.equal(act('check-out').error, undefined);
});

test('a completed stay cannot be extended and repriced after checkout', () => {
  const { create } = fixture();
  const { act, pay, current } = create();
  assert.equal(pay(800_000).error, undefined);
  assert.equal(act('check-in').error, undefined);
  assert.equal(act('check-out').error, undefined);
  assert.ok(current().checkedOutAt);
  const before = current();
  const result = act('edit', { draft: { ...draft, departure: addDays(day, 3) } });
  assert.equal(current().total, before.total, 'Repriced a checked-out stay');
  assert.equal(current().departure, before.departure);
  assert.ok(result.error);
  assert.ok(act('edit', { draft: { ...draft, expectedArrivalMinutes: 840 } }).error);
  const guest = { ...draft.guest, email: 'corrected@example.test' };
  assert.equal(act('edit', { draft: { ...draft, guest } }).error, undefined);
  assert.equal(current().guest.email, guest.email);
  assert.equal(current().total, before.total);
});

test('ride quantities preserve agreed charges, discount and receipts through catalog changes', () => {
  const { run, create, state } = fixture();
  const ride = { id: crypto.randomUUID(), category: 'activity', basis: 'ride', name: 'Sky Bike',
    amount: 50000, enabled: true, description: '', limit: 4, rooms: [] };
  const promo = { code: 'STAY', enabled: true, percent: false, amount: 20000, rooms: [],
    from: day, to: day, first: day, last: addDays(day, 2), minimum: 0, nights: 1, limit: 2 };
  function configure(addons, promotions) {
    const catalog = { included: {}, fee: 0, addons, promotions };
    assert.equal(run({ kind: 'policy', policy: { ...state().policy, catalog } }).error, undefined);
  }
  configure([ride], [promo]);
  const selection = n => ({ code: 'STAY', extras: n ? { [ride.id]: n } : {} });
  const { current, act, pay } = create({ selection: selection(2) });
  const edit = n => act('edit', { draft: { ...draft, selection: selection(n) } }).error;
  assert.equal(current().total, 880000);
  assert.equal(current().adjustments[0].category, 'activity');
  assert.equal(current().adjustments[0].quantity, 2);
  assert.match(edit(5), /quantity/);
  assert.equal(edit(1), undefined);
  assert.equal(current().deposit, 415000);
  assert.equal(pay(415000).error, undefined);
  const before = current();
  configure([{ ...ride, name: 'Renamed', amount: 90000 }], []);
  assert.equal(edit(3), undefined);
  assert.equal(current().total, 930000);
  assert.equal(current().deposit, 415000);
  assert.equal(current().adjustments[0].label, 'Sky Bike');
  assert.deepEqual(current().charges, before.charges);
  assert.deepEqual(current().deposits, before.deposits);
  assert.equal(remainingBalance(current()), 515000);
  configure([{ ...ride, enabled: false }], []);
  assert.match(edit(4), /quantity/);
  assert.equal(edit(2), undefined);
  assert.equal(pay(465000, 'test-002').error, undefined);
  assert.equal(edit(0), undefined);
  assert.equal(current().total, 780000);
  assert.equal(refundableAmount(current()), 100000);
  assert.equal(current().deposits.length, 2);
  assert.equal(current().status, 'confirmed');
  assert.match(edit(1), /quantity/);
});
