import assert from 'node:assert/strict';
import test from 'node:test';
import { quote, validateSearch } from './booking-preview.ts';
import { calendarQuery, guestAvailability, searchDates, unavailableArrivals } from '../../../../supabase/functions/guest-availability/catalog.ts';
import { guestCatalog } from '../../../../supabase/functions/_shared/demo/guest-catalog.ts';

const today = '2027-06-01';
const dates = { arrival: '2027-06-12', departure: '2027-06-14' };
const [[id, slug], [otherId, otherSlug]] = guestCatalog;
const photo = crypto.randomUUID();
const room = {
  id, name: 'Cottage', occupancy: 2, nightlyPrice: 500000, capacity: 2, photoIds: [photo],
  physical: [{id:'one', name:'Private unit name'}, {id:'two', name:'Another unit'}],
};
const stay = { ...dates, status:'confirmed', reference:'Private booking', guest:{name:'Private guest'},
  units:[{ type:id, assignment:{unitId:'one'} }] };
const read = (rooms, reservations = []) =>
  guestAvailability({rooms, reservations}, dates, 'https://local.test', Date.parse(today));

test('validate dates on both sides and reject property overrides and invalid parties', () => {
  for (const arrival of ['', '2027-05-31', '2027-06-31', dates.departure, '2027-07-02']) {
    const request = {...dates,arrival};
    assert.ok(validateSearch({...request, guests:'2'},today).error);
    assert.equal(searchDates(new URLSearchParams(request),today),undefined);
  }
  assert.deepEqual(searchDates(new URLSearchParams(dates),today),dates);
  assert.equal(searchDates(new URLSearchParams({...dates,property:'other'}),today),undefined);
  for (const guests of ['0', '1.5', '']) assert.ok(validateSearch({...dates,guests},today).error);
});

test('only listed overnight spaces and attached photos reach guests', () => {
  const url = 'https://local.test/functions/v1/guest-photo?id=' + photo + '&size=';
  const image = {card:url+'card',thumbnail:url+'thumbnail',gallery:url+'gallery'};
  const response = read([room, {...room,id:'draft',photoIds:['hidden']}, {...room,id:otherId,facility:true}],
    [stay]);
  assert.match(response.terms, /48 hours/);
  assert.equal(response.depositPercent, 50);
  const {listing} = response.options[0];
  assert.ok(listing.description);
  assert.deepEqual(response.options, [{listing,id:slug,name:'Cottage',sleeps:2,included:2,nightly:500000,minimum:1,
    start:840,end:720,available:1,stayPrice:1000000,photos:[image],
    prices:['2027-06-12','2027-06-13'].map(date => ({date,price:500000,percent:0}))}]);
});

test('require continuous availability through checkout, include timed blocks and ignore expired holds', () => {
  const block = {unitId:'two',arrival:dates.departure,departure:dates.departure,startMinute:660,endMinute:720,reason:'Private'};
  const held = {...stay,status:'pending',holdUntil:'2020-01-01T00:00:00Z'};
  const count = (patch, booking = stay) => (read([{...room,...patch}],[booking])).options[0].available;
  assert.equal(count({blocks:[block]}),0);
  assert.equal(count({blocks:[{...block,startMinute:720,endMinute:780}]}),1);
  assert.equal(count({},held),2);
  assert.equal(count({minimumNights:3}),0);
  assert.equal(count({blocks:[{...block,arrival:dates.arrival,startMinute:900}]},
    {...stay,arrival:'2027-06-13'}),0);
});

test('server stay prices drive mixed quotes and a 50% preview deposit', () => {
  const villa = {...room,id:otherId,occupancy:4,rates:[{kind:'overnight',price:790000,start:840,end:720}]};
  const {options} = read([room,villa]);
  const cottage = quote(options,{[slug]:1});
  assert.equal(cottage.total,1000000);
  assert.equal(cottage.deposit,500000);
  assert.equal(cottage.balance,500000);
  const mixed = quote(options,{[slug]:2,[otherSlug]:1});
  assert.equal(mixed.sleeps,8);
  assert.equal(mixed.total,3580000);
});

test('room calendar checks minimum stays, permits turnover, and exposes only unavailable arrivals', () => {
  const query = { month: '2027-06', room: slug };
  assert.deepEqual(calendarQuery(new URLSearchParams(query)), query);
  assert.equal(calendarQuery(new URLSearchParams({ ...query, month: '2027-13' })), undefined);
  assert.equal(calendarQuery(new URLSearchParams({ ...query, property: 'other' })), undefined);
  const unit = { ...room, physical: room.physical.slice(0, 1), minimumNights: 2 };
  const readMonth = (reservations, rooms = [unit]) =>
    unavailableArrivals({ rooms, reservations }, query, Date.parse(today));
  assert.deepEqual(readMonth([stay]), ['2027-06-11', '2027-06-12', '2027-06-13']);
  assert.deepEqual(readMonth([stay], [room]), []);
  assert.deepEqual(readMonth([{ ...stay, status: 'pending', holdUntil: '2027-05-31T00:00:00Z' }]), []);
  assert.equal(readMonth([], [{ ...unit, website: { published: false } }]), undefined);
  assert.deepEqual(readMonth([{ ...stay, arrival: '2027-07-01', departure: '2027-07-03' }]), ['2027-06-30']);
});

test('main website calendar only strikes dates with no published stay available', () => {
  const query = { month: '2027-06', room: 'any' };
  const unit = { ...room, physical: room.physical.slice(0, 1) };
  const villa = { ...room, id: otherId };
  const check = other => unavailableArrivals({ rooms: [unit, other], reservations: [stay] }, query, Date.parse(today));
  assert.deepEqual(check(villa), []);
  assert.deepEqual(check({ ...villa, website: { published: false } }), ['2027-06-12', '2027-06-13']);
});
