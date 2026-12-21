import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoCatalog, quoteStay, defaultPolicy, retainRedemption, addDays, lateCancellation } from '../_shared/demo/preview-data.ts';
import { report, csv } from '../_shared/demo/reports.ts';
import { manage } from '../guest-checkout/manage.ts';

const rooms = ['A', 'B'].map((id) => ({ id, name: id, occupancy: 4, capacity: 2, nightlyPrice: 100000 }));
const dates = { arrival: '2027-07-01', departure: '2027-07-03' };
const promotion = {
  code: 'ROOM',
  enabled: true,
  percent: false,
  rooms: ['A'],
  amount: 300000,
  minimum: 0,
  nights: 2,
  from: '2027-06-01',
  to: '2027-06-30',
  first: '2027-07-01',
  last: '2027-07-02',
  limit: 1,
};
const addons = ['booking', 'night', 'person', 'person-night'].map((basis) => ({
  id: crypto.randomUUID(),
  basis,
  enabled: true,
  limit: 2,
  amount: 1000,
  rooms: ['B'],
  name: basis,
}));
const catalog = { fee: 10000, included: { A: 1, B: 2 }, promotions: [promotion], addons };
const selection = { code: 'room', extras: Object.fromEntries(addons.map((a) => [a.id, 2])) };
const quote = (patch = {}, options = selection, party = 4, bookings = []) =>
  quoteStay(
    dates,
    party,
    { A: 1, B: 1 },
    bookings,
    undefined,
    undefined,
    rooms,
    { ...defaultPolicy, catalog: { ...catalog, ...patch } },
    '2027-06-30',
    options
  );

test('pool included guests, cap discounts at eligible charges and multiply each extra independently', () => {
  const result = quote();
  assert.deepEqual(
    result.adjustments.map((a) => a.total).sort((a, b) => a - b),
    [-200000, 2000, 4000, 8000, 16000, 20000]
  );
  assert.equal(result.total, 250000);
  assert.equal(result.deposit, 125000);
  assert.match(quote({}, selection, 9).error, /accommodate/);
  assert.match(quote({}, { extras: { [addons[0].id]: 3 } }).error, /quantity/);
  for (const patch of [
    { enabled: false },
    { to: '2027-06-29' },
    { last: '2027-07-01' },
    { minimum: 200001 },
    { nights: 3 },
  ]) {
    assert.match(quote({ promotions: [{ ...promotion, ...patch }] }).error, /promotion/);
  }
});

test('expired and cancelled unpaid holds release usage, confirmed cancellations retain it', () => {
  const hold = {
    ...dates,
    ...quote(),
    reference: 'TEST',
    status: 'pending',
    holdUntil: new Date(Date.now() + 60000).toISOString(),
  };
  const calculate = (patch) => quote({}, selection, 4, [{ ...hold, ...patch }]);
  assert.match(calculate({}).error, /promotion/);
  assert.equal(calculate({ holdUntil: new Date(0).toISOString() }).total, 250000);
  assert.equal(calculate({ status: 'cancelled' }).total, 250000);
  assert.match(
    calculate({ ...retainRedemption({ ...hold, status: 'confirmed' }), status: 'cancelled' }).error,
    /promotion/
  );
});

test('reports separate overnight occupancy, creation, receipts and timed stays', () => {
  const r = {
    ...dates,
    ...quote(),
    createdAt: '2027-06-30T16:00:00Z',
    source: 'website',
    reference: 'WEB-TEST',
    partySize: 4,
    deposits: [{ at: '2027-07-01T13:00:00Z', amount: 300000 }],
    status: 'confirmed',
    guest: { name: 'Private', email: 'private@example.test' },
  };
  const visit = {
    ...r,
    reference: 'DAY',
    schedule: { kind: 'day', start: 600, end: 900 },
    departure: r.arrival,
    units: [r.units[0]],
    total: 10000,
    deposits: [],
    source: 'staff',
    adjustments: [],
    charges: [],
  };
  const f = { from: r.arrival, to: r.arrival, status: '', source: '', room: '' };
  const data = report(rooms, [r, visit], f);
  assert.equal(data.metrics['Occupied nights'], 2);
  assert.equal(data.metrics.Occupancy, '50.0%');
  assert.equal(data.metrics['Timed visits'], 1);
  assert.equal(data.metrics['Add-ons PHP'], '300.00');
  assert.equal(data.metrics['Overpayments PHP'], '500.00');
  assert.equal(data.metrics['Collected PHP'], '3000.00');
  assert.equal(data.metrics['Staff'], 1);
  assert.equal(report(rooms, [r, visit], { ...f, source: 'website' }).records.length, 1);
  const next = addDays(r.arrival, 1);
  assert.equal(report(rooms, [r, visit], { ...f, from: next, to: next }).metrics['Collected PHP'], '0.00');
  assert.doesNotMatch(csv(data.records), /private/i);
  assert.match(csv([{ Accommodation: '=unsafe' }]), /"'=unsafe"/);
  assert.ok(manage({ action: 'view', token: '' }, { reservations: [visit], rooms }, r.arrival, visit.reference).error);
  assert.equal(lateCancellation(r, Date.parse('2027-06-29T06:00:00Z')), true);
});

test('Manila date bases select distinct records and reconcile net room revenue for each night', () => {
  const booking = {
    ...dates,
    ...quote(),
    createdAt: '2027-06-29T16:00:00Z',
    reference: 'WEB-X',
    source: 'website',
    partySize: 4,
    status: 'confirmed',
    deposits: [{ amount: 10000, at: '2027-07-31T16:00:00Z', paymentReference: 'PRIVATE' }],
  };
  const run = (basis, date, room = '') =>
    report(rooms, [booking], { basis, from: date, to: date, room, source: '', status: '' });
  assert.equal(run('stay', '2027-07-03').records.length, 0);
  assert.equal(run('arrival', '2027-07-02').records.length, 0);
  assert.equal(run('arrival', '2027-07-01').records.length, 1);
  assert.equal(run('created', '2027-06-30').daily[0]['Average lead days'], '1.0');
  assert.equal(run('payment', '2027-07-31').records.length, 0);
  const cash = run('payment', '2027-08-01');
  assert.equal(cash.transactions[0]['Recorded (Manila)'], '2027-08-01 00:00:00');
  assert.equal(cash.records[0]['Payment status'], 'Partial');
  assert.equal(cash.records[0]['Deposit due PHP'], '1150.00');
  assert.equal(cash.records[0].Rooms, 2);
  assert.equal(cash.records[0].Nights, 2);
  assert.doesNotMatch(csv(cash.transactions), /PRIVATE/);
  const stay = run('stay', '2027-07-02');
  assert.equal(stay.occupancy[0]['Room revenue PHP'], '1000.00');
  assert.equal(stay.metrics['ADR PHP'], '500.00');
  assert.equal(stay.metrics['RevPAR PHP'], '250.00');
  assert.equal(run('stay', '2027-07-02', 'A').metrics['Room revenue PHP'], '0.00');
  assert.equal(run('stay', '2027-07-02', 'B').metrics['Room revenue PHP'], '1000.00');
  booking.wholeResort = true;
  assert.equal(run('stay', '2027-07-02').metrics['ADR PHP'], 'Unavailable');
  assert.throws(() => run('invalid', '2027-07-02'));
});

test('manual refunds require admin payment rights, stay bounded and keep private reasons and references out of CSV', async () => {
  const { createWorkspace } = await import('../_shared/demo/workspace.ts');
  const { applyChange, allowed } = await import('./actions.ts');
  const store = createWorkspace('2027-07-01', 'Tester', false);
  const r = {
    ...dates,
    ...quote(),
    reference: 'WEB-Y',
    source: 'website',
    status: 'cancelled',
    partySize: 4,
    activity: [{ message: 'Reservation cancelled', at: '2027-06-30T16:00:00Z' }],
    requests: [{ type: 'cancel', status: 'approved', reason: 'PRIVATE' }],
    deposits: [{ amount: 10000, at: '2027-06-29T16:00:00Z', paymentReference: 'PRIVATE' }],
  };
  store.setState({ reservations: [r] });
  const change = { kind: 'refund', reference: r.reference, payment: { amount: 6000, reference: 'PRIVATE-REFUND' } };
  const permissions = ['reservations.view', 'reservations.record_payment'];
  assert.equal(allowed(change, 'employee', permissions), false);
  assert.equal(allowed(change, 'resort_admin', permissions.slice(0, 1)), false);
  assert.equal(allowed(change, 'resort_admin', permissions), true);
  assert.ok(applyChange(store, change, true, false).error);
  assert.equal(applyChange(store, change, true, true).error, undefined);
  assert.ok(applyChange(store, { ...change, payment: { amount: 1, reference: 'private-refund' } }, true, true).error);
  assert.ok(applyChange(store, { ...change, payment: { amount: 4001, reference: 'another' } }, true, true).error);
  const bookings = store.getState().reservations;
  const f = { room: '', status: '', source: '', from: '2027-07-01', to: '2027-07-01', basis: 'cancelled' };
  const data = report(rooms, bookings, f);
  assert.equal(data.cancellations[0].Reason, 'Guest request');
  assert.equal(data.cancellations[0]['Net paid PHP'], '40.00');
  const day = new Date(Date.parse(bookings[0].deposits[0].at) + 28800000).toISOString().slice(0, 10);
  const cash = report(rooms, bookings, { ...f, basis: 'payment', from: day, to: day });
  assert.equal(cash.transactions.find((t) => t.Type === 'Refund')['Amount PHP'], '60.00');
  assert.doesNotMatch(csv(data.cancellations) + csv(cash.transactions) + csv(data.records), /PRIVATE/);
});

test('cancellation rates use mixed outcomes only and stay out of event and status exports', () => {
  const bookings = Array.from({ length: 10 }, (_, i) => ({
    ...dates,
    ...quote(),
    reference: 'TEST-' + i,
    source: 'website',
    partySize: 2,
    deposits: [],
    status: i === 0 ? 'cancelled' : 'confirmed',
    activity: i === 0 ? [{ message: 'Reservation cancelled', at: '2027-07-01T01:00:00Z' }] : [],
  }));
  const f = { from: '2027-07-01', to: '2027-07-31', room: '', source: '', status: '', basis: 'arrival' };
  assert.equal(report(rooms, bookings, f).metrics['Cancellation rate'], '10.0%');
  for (const change of [{ basis: 'cancelled' }, { status: 'cancelled' }, { status: 'confirmed' }]) {
    const d = report(rooms, bookings, { ...f, ...change });
    assert.equal(d.metrics.Cancellations, change.status === 'confirmed' ? 0 : 1);
    assert.doesNotMatch(csv([d.metrics]), /Cancellation rate/);
  }
});

test('a receipt or refund cannot be credited to another booking at the same property', async () => {
  const { createWorkspace } = await import('../_shared/demo/workspace.ts');
  const { applyChange } = await import('./actions.ts');
  const store = createWorkspace('2027-07-01', 'Tester', true);
  const [first, second] = store
    .getState()
    .reservations.filter((r) => r.status === 'confirmed' && r.arrival > '2027-07-01' && r.deposits.length);
  const pay = (r, reference) => store.getState().recordPayment(r.reference, 100, reference);
  assert.equal(pay(first, '  QA-Same  '), undefined);
  assert.match(pay(second, 'qa-same'), /already been recorded/);
  assert.equal(store.getState().recordException(first.reference, 'cancel'), undefined);
  const refund = (reference) =>
    applyChange(store, { kind: 'refund', reference: first.reference, payment: { amount: 100, reference } }, true, true);
  assert.ok(refund(second.deposits[0].paymentReference).error);
  assert.equal(refund('QA-Refund').error, undefined);
  assert.match(pay(second, ' qa-refund '), /already been recorded/);
  assert.equal(pay(second, 'QA-Other'), undefined);
});

test('demo catalog keeps custom pricing, renamed rides and disabled legacy samples', () => {
  const seeded = demoCatalog(catalog);
  assert.equal(seeded.addons.length, catalog.addons.length + 1);
  const sample = seeded.addons.at(-1);
  assert.equal(sample.name, 'Sky Bike');
  assert.equal(sample.enabled, true);
  for (const patch of [{ name: 'Rail Bike' }, { id: crypto.randomUUID() }]) {
    const edited = { ...seeded, addons: [{ ...sample, ...patch, amount: 65000, enabled: false }] };
    assert.equal(demoCatalog(edited), edited);
  }
});
