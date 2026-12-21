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
