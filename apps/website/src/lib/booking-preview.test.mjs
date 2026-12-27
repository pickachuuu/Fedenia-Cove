import assert from 'node:assert/strict';
import test from 'node:test';
import { groupOffers, changeMode, availableAlternative, quote, validateSearch, visitOptions } from './booking-preview.ts';
import { calendarQuery, guestAvailability, searchDates, unavailableArrivals } from '../../../../supabase/functions/guest-availability/catalog.ts';
import { guestCatalog } from '../../../../supabase/functions/_shared/demo/guest-catalog.ts';

const today = '2027-06-01';
const dates = { arrival: '2027-06-12', departure: '2027-06-14' };
const [[id, slug], [otherId, otherSlug]] = guestCatalog;
const photo = crypto.randomUUID();
const room = {
  id, name: 'Villa', occupancy: 2, nightlyPrice: 500000, capacity: 2, photoIds: [photo],
  physical: [{id:'one', name:'Private unit name'}, {id:'two', name:'Another unit'}],
};
const stay = { ...dates, status:'confirmed', reference:'Private booking', guest:{name:'Private guest'},
  units:[{ type:id, assignment:{unitId:'one'} }] };
const read = (rooms, reservations = []) =>
  guestAvailability({rooms, reservations}, dates, 'https://local.test', Date.parse(today));

test('validate dates on both sides and reject property overrides and invalid parties', () => {
  for (const arrival of ['', '2027-05-31', '2027-06-31', '2027-07-02']) {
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
  assert.deepEqual(response.options, [{listing,id:slug,name:'Villa',sleeps:2,included:2,nightly:500000,minimum:1,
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

test('same-day searches use published hours and reject interval overrides', () => {
  const visit = { arrival: today, departure: today };
  assert.deepEqual(validateSearch({ ...visit, guests: '2' }, today), { nights: 0, party: 2 });
  assert.deepEqual(searchDates(new URLSearchParams(visit), today), visit);
  for (const patch of [{start:'480',end:'1020'}, {hours:'3'}, { hours: '0' }, { hours: '2.5' }, { start: '1440' }, { start: '-1' },
    { start: '600', departure: dates.departure }]) {
    assert.equal(searchDates(new URLSearchParams({ ...visit, ...patch }), today), undefined);
  }
});

test('the cart only combines rooms with the chosen visit type and hours', () => {
  const day = { kind: 'day', start: 540, end: 780 };
  const hourly = { ...day, kind: 'hourly' };
  const offers = [
    { id: slug, available: 0, visit: day },
    { id: slug, available: 1, visit: hourly },
    { id: otherSlug, available: 1, visit: hourly },
    { id: otherSlug, available: 1, visit: { ...hourly, end: 840 } },
  ];
  assert.deepEqual(visitOptions(offers).options, offers.slice(1, 3));
  assert.deepEqual(visitOptions(offers, day).options, [offers[0]]);
  assert.equal(visitOptions(offers, undefined, slug).visits.size, 2);
  assert.deepEqual(visitOptions(offers, { ...hourly, start: 600 }).options, []);
});

test('Amihan requires day-use hours even when a legacy nightly price remains', () => {
  const [id, slug] = [...guestCatalog].find(([,slug]) => slug === 'amihan-beach-cottage');
  const cottage = { ...room, id, name: 'Amihan Beach Cottage' };
  assert.deepEqual(read([cottage]).options, []);
  const rate = {kind:'day',start:480,end:1020,price:250000};
  const published = {...cottage, rates:[rate], photoIds:Array.from({length:4},()=>crypto.randomUUID())};
  const overnight = read([published]);
  assert.deepEqual(overnight.modes, {day:[slug], overnight:[]});
  assert.deepEqual(overnight.options, []);
  const result = guestAvailability({rooms:[published],reservations:[]},
    {...dates,departure:dates.arrival}, 'https://local.test', Date.parse(today));
  assert.equal(result.options[0].photos.length,1);
  assert.equal(result.options[0].stayPrice,250000);
  assert.doesNotMatch(result.terms,/nights/);
});

test('day calendars respect the exact published session, closing time and adjacent nights', () => {
  const rate = {kind:'day',start:480,end:1020,price:200000};
  const villa = {...room,physical:room.physical.slice(0,1),rates:[rate]};
  const params = new URLSearchParams({month:'2027-06',room:'any',mode:'day',start:'480',end:'1020'});
  const query = calendarQuery(params);
  const snapshot = {rooms:[villa],reservations:[stay]};
  assert.deepEqual(unavailableArrivals(snapshot,query,Date.parse(today+'T07:59:00+08:00')),['2027-06-12','2027-06-13','2027-06-14']);
  assert.ok(unavailableArrivals(snapshot,{...query,start:600},Date.parse(today+'T07:59:00+08:00')).includes(today));
  const atOpening = Date.parse(today+'T08:00:00+08:00');
  const results = guestAvailability(snapshot,{arrival:today,departure:today},'https://local.test',atOpening);
  assert.equal(results.options[0].started,true);
  assert.equal(results.options[0].available,0);
  assert.ok(unavailableArrivals(snapshot,query,atOpening).includes(today));
});

test('switching modes preserves the stay length and guest count across a date change', () => {
  const visit = changeMode({...dates, guests:'4'}, true);
  assert.equal(visit.departure,dates.arrival);
  const stay = changeMode({...visit,arrival:'2027-06-17',departure:'2027-06-17'},false);
  assert.equal(stay.departure,'2027-06-19');
  assert.equal(stay.guests,'4');
});

test('alternatives must fit the group in one session and respect the selected room', () => {
  const morning = {id:'one',available:1,sleeps:2,visit:{kind:'day',start:480,end:720}};
  const afternoon = {...morning,id:'two',visit:{kind:'day',start:780,end:1020}};
  assert.equal(availableAlternative([morning,afternoon],4),undefined);
  assert.equal(availableAlternative([morning,afternoon],2,'missing'),undefined);
  assert.equal(availableAlternative([morning,{...morning,id:'three'}],4).id,'three');
  assert.equal(availableAlternative([{...morning,available:0}],1),undefined);
});

test('All groups rates by space and keeps sold-out nights separate from open visits', () => {
  const sold = {id:'villa',available:0,stayPrice:0};
  const stay = {id:'room',available:1,stayPrice:420000};
  const visit = {id:'room',available:1,visit:{kind:'day',start:480,end:1020},stayPrice:300000};
  const cottage = {...visit,id:'cottage'};
  const groups = groupOffers([sold, stay], [visit, cottage]);
  assert.deepEqual(groups.map(group => group.room.id), ['room','cottage','villa']);
  assert.deepEqual(groups[0].rates,[stay,visit]);
  assert.deepEqual(groupOffers([sold], [{...visit,id:'villa'}])[0].rates.map(rate=>rate.available), [0,1]);
});

test('checkout requires one continuous unit even when every night has inventory', () => {
  const now = Date.parse('2026-12-23');
  const arrival = '2027-01-14';
  const month = { month: '2027-01', room: 'any' };
  const snapshot = { rooms: [room], reservations: [
    { ...stay, arrival, departure: '2027-01-15' },
    { ...stay, arrival: '2027-01-15', departure: '2027-01-16', reference: 'second',
      units: [{ type: id, assignment: { unitId: 'two' } }] },
  ] };
  assert.deepEqual(unavailableArrivals(snapshot, month, now), []);
  const query = calendarQuery(new URLSearchParams({ ...month, arrival }));
  assert.deepEqual(query, { ...month, arrival });
  const closed = unavailableArrivals(snapshot, query, now);
  assert.equal(closed.includes('2027-01-15'), false);
  assert.equal(closed.includes('2027-01-16'), true);
  for (let day = 15; day <= 31; day++) {
    const departure = '2027-01-' + day;
    const result = guestAvailability(snapshot, { arrival, departure }, 'https://local.test', now);
    assert.equal(closed.includes(departure), !result.options.some(option => option.available), departure);
  }
  snapshot.rooms.push({ ...room, id: otherId });
  assert.equal(unavailableArrivals(snapshot, query, now).includes('2027-01-16'), false);
  assert.equal(unavailableArrivals(snapshot, { ...query, room: slug }, now).includes('2027-01-16'), true);
});

test('checkout respects minimum nights across months and permits departure on the next arrival', () => {
  const query = { month: '2027-07', room: slug, arrival: '2027-06-30' };
  const snapshot = { rooms: [{ ...room, minimumNights: 2, physical: room.physical.slice(0, 1) }],
    reservations: [{ ...stay, arrival: '2027-07-02', departure: '2027-07-04' }] };
  const closed = unavailableArrivals(snapshot, query, Date.parse(today));
  assert.equal(closed.includes('2027-07-01'), true);
  assert.equal(closed.includes('2027-07-02'), false);
  assert.equal(closed.includes('2027-07-03'), true);
  for (const patch of [{ arrival: '2027-06-31' }, { mode: 'day' }, { property: 'other' }]) {
    assert.equal(calendarQuery(new URLSearchParams({ ...query, ...patch })), undefined);
  }
});
