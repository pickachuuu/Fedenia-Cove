import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPolicy, defaultTerms, quoteStay, validatePricing, addDays } from '../_shared/demo/preview-data.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { guestAvailability } from '../guest-availability/catalog.ts';
import { checkout, command } from '../guest-checkout/checkout.ts';
import { demoRequest } from '../_shared/demo/commands.ts';
import { applyChange } from './actions.ts';
import { quote } from '../../../apps/website/src/lib/booking-preview.ts';

const [[id, slug]] = guestCatalog;
const room = { id, name: 'Suite', occupancy: 3, capacity: 2, nightlyPrice: 500000,
  physical: [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }] };
const today = '2027-06-01';
const now = Date.parse(today);
const dates = { arrival: '2027-06-10', departure: '2027-06-14' };
const guest = { name: 'Demo', email: 'demo@example.test', phone: '09171234567' };
const rule = { name: 'Weekend', scope: 'weekday', days: [5,6,0], percent: 15, enabled: true, rooms: [], kinds: [] };
const season = { ...rule, name: 'Season', scope: 'season', from: '2027-06-12', to: '2027-06-13', percent: 25 };
const special = { ...rule, name: 'Special', scope: 'date', date: '2027-06-13', percent: -10 };
const terms = { ...defaultTerms, version: 2, depositPercent: 35, minAdvance: 9, maxAdvance: 10, maxNights: 4 };
const policy = { ...defaultPolicy, rules: [special, rule, season], terms };
const state = { rooms: [room], policy, reservations: [] };
const calculate = stay => quoteStay(stay, 2, { [id]: 2 }, [], undefined, undefined, [room], policy, today);

test('640 staff, website and hold quotes agree across leap day, year end and odd-centavo rates', async () => {
  const nightly = 100051;
  const rooms = [{...room, nightlyPrice:nightly}];
  for (const arrival of ['2027-12-31','2028-02-28','2028-02-29','2028-03-31']) {
    const clock = Date.parse(arrival+'T23:59:50+08:00');
    for (const nights of [1,2,7,30]) for (const percent of [-99,-10,15,1000]) {
      const stay = {arrival,departure:addDays(arrival,nights)};
      const rules = [{...special,date:arrival,percent}];
      // Calculate the first night and deposit independently with integer half-up rounding.
      const first = Math.floor((nightly*(100+percent)+50)/100);
      for (const depositPercent of [1,35,50,99,100]) {
        const policy = {...defaultPolicy,terms:{...defaultTerms,depositPercent},rules};
        const data = {rooms,policy,reservations:[]};
        const catalog = guestAvailability(data,stay,'',clock);
        for (const quantity of [1,2]) {
          const total = (first+nightly*(nights-1))*quantity;
          const deposit = Math.max(1,Math.floor((total*depositPercent+50)/100));
          const preview = quote(catalog.options,{[slug]:quantity},catalog.depositPercent);
          const staff = quoteStay(stay,quantity,{[id]:quantity},[],undefined,undefined,rooms,policy,arrival);
          const input = command.parse({action:'hold',token:crypto.randomUUID(),...stay,guest,accepted:true,
            partySize:quantity,total,deposit,lines:[{id:slug,quantity,nightly,start:840,end:720}]});
          const {result,changes} = await checkout(input,data,arrival,clock);
          for (const q of [preview,staff,result]) assert.deepEqual([q.total,q.deposit],[total,deposit]);
          assert.equal(Date.parse(result.holdUntil),clock+10000);
          assert.equal(changes.reservations[0].units.length,quantity);
        }
      }
    }
  }
});

test('price each night once, preserve the checkout boundary and reject overlapping targets', () => {
  const result = calculate(dates);
  assert.deepEqual(result.charges.map(c => c.percent), [0,15,25,-10]);
  assert.equal(result.total, 4300000);
  assert.equal(result.deposit, 1505000);
  assert.match(validatePricing([season, { ...season, from: season.to }], [room], terms), /overlaps/);
  assert.equal(validatePricing([season, { ...season, enabled: false }], [room], terms), undefined);
  assert.equal(validatePricing([{ ...rule, kinds: ['day'] }, { ...rule, kinds: ['hourly'] }], [room], terms), undefined);
  assert.match(calculate({ ...dates, arrival: '2027-06-09' }).error, /days/);
  assert.match(calculate({ ...dates, arrival: '2027-06-12' }).error, /days/);
  assert.match(calculate({ ...dates, departure: '2027-06-15' }).error, /nights/);
  assert.match(guestAvailability(state, { ...dates, arrival: '2027-06-12' }, '', now).restriction, /days/);
});

test('day use, fixed and hourly visits use the arrival date even across midnight', () => {
  for (const [kind,start,end,hours] of [['day',480,900,1],['fixed',1380,120,1],['hourly',1380,120,3]]) {
    const visit = { arrival: '2027-06-11', departure: end < start ? '2027-06-12' : '2027-06-11', schedule: { kind, start, end } };
    const rate = kind === 'day' ? { kind, start, end, price: 10001 } : { kind, hours: 3, price: 10001 };
    const result = quoteStay(visit, 1, { [id]: 1 }, [], undefined, undefined, [{ ...room, rates: [rate] }], policy, today);
    assert.equal(result.total, 11501 * hours);
  }
});

test('website and staff totals match, stale terms fail and active holds keep agreed terms', async () => {
  const catalog = guestAvailability(state, dates, '', now);
  const preview = quote(catalog.options, { [slug]: 2 }, catalog.depositPercent);
  const staff = calculate(dates);
  assert.equal(preview.total, staff.total);
  assert.equal(preview.deposit, staff.deposit);
  const token = crypto.randomUUID();
  const hold = command.parse({ action:'hold', token, ...dates, guest, accepted:true, partySize:2, version:catalog.version,
    total:preview.total, deposit:preview.deposit, lines:[{ id:slug, quantity:2, nightly:500000, start:840, end:720 }] });
  assert.ok((await checkout({ ...hold, version:1 }, state, today, now)).error);
  const { changes } = await checkout(hold, state, today, now);
  assert.deepEqual(changes.reservations[0].charges, staff.charges);
  const paid = await checkout({ action:'pay', token, plan:'deposit', outcome:'success', currency:'PHP', amount:staff.deposit },
    { ...state, policy:defaultPolicy, reservations:changes.reservations }, today, now + 1000);
  assert.equal(paid.result.status, 'confirmed');
  assert.match(paid.changes.communications[0].body, /35% deposit/);
});

test('changing guest count recalculates the guest fee without repricing a confirmed room', () => {
  const catalog = { included:{[id]:1}, fee:20000, addons:[], promotions:[] };
  const store = createWorkspace(today, 'Desk', false);
  store.setState({rooms:[room], policy:{...defaultPolicy,catalog}});
  const draft = {...dates, guest, quantities:{[id]:1}, partySize:1};
  const {reference} = store.getState().createReservation(draft);
  assert.ifError(store.getState().recordDeposit(reference,1000000,'receipt-1'));
  const original = store.getState().reservations[0];
  store.setState({rooms:[{...room,nightlyPrice:800000}], policy:{...defaultPolicy,catalog,terms}});
  assert.ifError(store.getState().updateReservation(reference,{...draft,partySize:2}));
  const updated = store.getState().reservations[0];
  assert.equal(updated.total,2080000);
  assert.deepEqual(updated.charges,original.charges);
  assert.deepEqual(updated.terms,original.terms);
  assert.equal(updated.deposit,1040000);
  assert.deepEqual(updated.deposits,original.deposits);
  assert.match(store.getState().updateReservation(reference,{...draft,partySize:4}),/accommodate/);
});

test('direct cancellation of a legacy reservation without saved terms requires admin review', () => {
  const store = createWorkspace(today, 'Desk', false);
  store.setState({rooms:[room]});
  const {reference} = store.getState().createReservation({...dates, guest, quantities:{[id]:1}, partySize:1});
  const legacy = {...store.getState().reservations[0],terms:undefined};
  store.setState({reservations:[legacy]});
  const cancel = {kind:'cancel',reference};
  assert.match(applyChange(store,cancel).error,/Resort Admin/);
  assert.equal(store.getState().reservations[0],legacy);
  assert.ifError(applyChange(store,cancel,true,true).error);
});

test('saved policy versions survive later edits and late cancellation needs admin review', () => {
  const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
  const store = createWorkspace(day, 'Admin', false);
  store.setState({ rooms:[room] });
  const change = demoRequest.parse({ version:1, change:{ kind:'policy', policy:{ ...policy, terms:defaultTerms } } }).change;
  assert.equal(applyChange(store, change).error, undefined);
  const draft = { arrival:day, departure:addDays(day,1), guest, quantities:{[id]:1}, partySize:1 };
  const { reference } = applyChange(store, { kind:'create', draft });
  assert.ok(reference);
  const saved = store.getState().reservations[0];
  assert.equal(saved.terms.version, 2);
  assert.equal(applyChange(store, { kind:'policy', policy:{ ...policy, rules:[] } }).error, undefined);
  assert.equal(store.getState().policy.terms.version, 3);
  assert.deepEqual(store.getState().reservations[0], saved);
  const cancel = { kind:'cancel', reference };
  assert.match(applyChange(store, cancel).error, /Resort Admin/);
  assert.equal(applyChange(store, cancel, true, true).error, undefined);
  assert.equal(store.getState().reservations[0].status, 'cancelled');
});
