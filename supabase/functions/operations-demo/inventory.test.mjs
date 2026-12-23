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

test('cottage and custom day categories prohibit sleeping even with legacy prices', () => {
  const { save, store } = setup();
  const cottage = { ...suite, name:'Open cottage', category:'cottage' };
  assert.match(save(cottage).error,/non-sleeping/);
  const sleeping = {kind:'overnight',start:840,end:720,price:300000};
  assert.match(save({...cottage,rates:[sleeping]}).error,/non-sleeping/);
  const rate = {...event.schedule,price:250000};
  const website = {published:true,description:'Under the palms',story:'',heading:'',features:[],captions:{}};
  assert.equal(save({...cottage,rates:[rate],website}).error,undefined);
  const [room] = store.getState().rooms;
  assert.equal(room.bookingType,'day');
  assert.equal(room.nightlyPrice,0);
  const legacy = {...room, bookingType:undefined, nightlyPrice:300000,rates:[sleeping]};
  assert.equal(resortCapacity([legacy]),0);
  assert.ok(quoteStay(overnight,2,{[room.id]:1},[],undefined,undefined,[legacy]).error);
  assert.equal(quoteStay(event,2,{[room.id]:1},[],undefined,undefined,[room]).total,250000);
  const custom = {name:'Beach shelters',facility:false,bookingType:'day'};
  assert.ok(save({...suite,name:'Shelter',newCategory:custom}).error);
  assert.equal(save({...suite,name:'Shelter',rates:[rate],newCategory:custom}).error,undefined);
  assert.equal(store.getState().rooms[0].bookingType,'day');
  assert.ok(save({...hall,name:'Private hall',website}).error);
});

test('day and overnight sales share a unit through cleaning and preserve legacy stays', () => {
  const room = {id:'one',name:'Mixed',capacity:1,occupancy:3,nightlyPrice:300000,cleaning:60,
    rates:[{kind:'overnight',start:840,end:720,price:300000},{...event.schedule,price:250000}]};
  const booked = {...event,status:'confirmed',reference:'held',units:[{type:room.id,cleaning:60}]};
  assert.equal(availableUnits(room,overnight,[booked]),0);
  const later = {...overnight,schedule:{kind:'overnight',start:1080,end:720}};
  assert.equal(availableUnits(room,later,[booked]),1);
  assert.equal(availableUnits(room,{...later,schedule:{...later.schedule,start:1079}},[booked]),0);
  const legacy = {...overnight,status:'confirmed',reference:'legacy',units:booked.units,partySize:2,total:300000,deposit:150000};
  const converted = {...room,category:'cottage'};
  const before = structuredClone(legacy);
  assert.equal(availableUnits(converted,event,[legacy]),0);
  assert.equal(quoteStay(overnight,2,{one:1},[legacy],legacy,undefined,[converted]).total,300000);
  assert.deepEqual(legacy,before);
});
