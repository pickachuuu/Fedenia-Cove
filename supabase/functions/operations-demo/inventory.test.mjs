import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRequest } from '../_shared/demo/commands.ts';
import { availableUnits, categoryId, categoriesFor, resortCapacity, quoteStay } from '../_shared/demo/preview-data.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { allowed, applyChange } from './actions.ts';

const today = '2027-03-16';
const day = { start: 480, end: 1020, price: 4000000, guests: 100 };
const hall = { kind: 'room', name: 'Hall', category: 'hall', occupancy: 120, capacity: 1,
  nightlyPrice: 0, rates: [{ kind: 'day', start: 480, end: 1020, price: 900000 }] };
const suite = { kind: 'room', name: 'Suite', category: 'room', occupancy: 2, capacity: 2, nightlyPrice: 300000 };
const event = { arrival: today, departure: today, schedule: { kind: 'day', start: 480, end: 1020 },
  guest: { name: 'Test', email: '', phone: '' }, partySize: 90, quantities: {} };
const terms = { total: day.price, deposit: day.price / 2 };
const overnight = { ...event, departure: '2027-03-17', schedule: undefined, partySize: 4 };
const policy = { start: 840, end: 720, cleaning: 0, exclusive: { day } };
function setup() {
  const store = createWorkspace(today, 'resort_admin', false);
  const save = change => applyChange(store, demoRequest.parse({ version: 1, change }).change);
  for (const change of [suite, hall, { kind: 'policy', policy }]) assert.equal(save(change).error, undefined);
  return { store, save, rooms: store.getState().rooms };
}

test('categories are admin-only, stable across renames, and archived only when unused', () => {
  const { save, store, rooms } = setup();
  const change = { kind: 'category', name: 'Pavilion', facility: true };
  assert.equal(allowed(change, 'reservations_staff', ['accommodations.view']), false);
  assert.equal(allowed(change, 'resort_admin', ['accommodations.view']), true);
  assert.equal(categoryId({ id: 'villa-123' }), 'villa');
  assert.equal(save(change).error, undefined);
  const id = categoriesFor(store.getState().policy).at(-1).id;
  assert.ok(save({ ...change, name: ' pavilion ' }).error);
  assert.equal(save({ ...hall, id: rooms[0].id, category: id }).error, undefined);
  assert.equal(save({ ...change, id, name: 'Venue' }).error, undefined);
  assert.equal(categoryId(store.getState().rooms[0]), id);
  assert.ok(save({ ...change, id, archived: true }).error);
  assert.equal(save({ ...hall, id: rooms[0].id }).error, undefined);
  assert.equal(save({ ...change, id, archived: true }).error, undefined);
  assert.ok(save({ ...hall, category: id, name: 'Second hall' }).error);
  assert.equal(save({ ...change, id, archived: false }).error, undefined);
  assert.equal(save({ kind: 'policy', policy }).error, undefined);
  assert.equal(categoriesFor(store.getState().policy).at(-1).id, id);
});

test('inline categories and inventory are validated together', () => {
  const { save, store } = setup();
  const newCategory = { name: 'Conference', facility: true };
  assert.ok(save({ ...suite, newCategory, name: 'Event' }).error);
  assert.equal(categoriesFor(store.getState().policy).length, 4);
  assert.equal(save({ ...hall, newCategory, name: 'Conference space' }).error, undefined);
  assert.equal(store.getState().rooms[0].category, categoriesFor(store.getState().policy).at(-1).id);
});

test('exclusive overnight price covers all units but only beds count toward occupancy', () => {
  const { rooms, save, store } = setup();
  assert.equal(resortCapacity(rooms), 4);
  assert.ok(save({ kind: 'create', draft: { ...overnight, partySize: 5, wholeResort: terms } }).error);
  assert.ok(save({ kind: 'create', draft: { ...overnight, wholeResort: terms } }).reference);
  const [booking] = store.getState().reservations;
  assert.equal(booking.units.length, 3);
  assert.equal(booking.total, terms.total);
  assert.equal(availableUnits(rooms[0], event, [booking]), 0);
});

test('exclusive day bookings block all sales until cancelled, including inventory added later', () => {
  const { rooms, save, store } = setup();
  const draft = { ...event, wholeResort: terms };
  assert.ok(save({ kind: 'create', draft: { ...draft, partySize: 101 } }).error);
  const { reference } = save({ kind: 'create', draft });
  assert.ok(reference);
  assert.equal(save({ ...suite, name: 'Another suite' }).error, undefined);
  for (const room of store.getState().rooms) assert.equal(availableUnits(room, event, store.getState().reservations), 0);
  const direct = { kind: 'create', draft: { ...event, quantities: { [rooms[0].id]: 1 } } };
  assert.ok(save(direct).error);
  assert.equal(save({ kind: 'cancel', reference }).error, undefined);
  assert.ok(save(direct).reference);
  assert.ok(save({ kind: 'create', draft }).error);
  assert.ok(save({ kind: 'create', draft: { ...overnight, wholeResort: terms } }).error);
});

test('day packages require configured hours and respect facility closures', () => {
  const { rooms } = setup();
  assert.ok(quoteStay(event, 1, {}, [], undefined, terms, rooms).error);
  assert.ok(quoteStay({ ...event, schedule: { ...event.schedule, end: 1050 } }, 1, {}, [], undefined, terms, rooms, policy).error);
  rooms[0].blocks = [{ arrival: today, departure: '2027-03-17', units: 1 }];
  assert.match(quoteStay(event, 1, {}, [], undefined, terms, rooms, policy).error, /Hall is closed/);
});
