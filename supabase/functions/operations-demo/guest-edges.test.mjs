import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRequest } from '../_shared/demo/commands.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { bookingEmailHtml } from '../_shared/demo/booking-email.ts';
import { makeConfirmation } from '../_shared/demo/communications.ts';
import { sampleReservations } from '../_shared/demo/preview-data.ts';
import { applyChange } from './actions.ts';

const day = '2027-01-03';
const guest = { name: 'Zoë de la Cruz', email: 'zoe@example.test', phone: '09171111111' };
function setup() {
  const store = createWorkspace(day, 'Test staff', false);
  store.setState({ rooms: [{ id: 'villa', name: 'Villa', occupancy: 2, capacity: 4, nightlyPrice: 400000 }] });
  function create(person, options = {}) {
    const draft = { guest: person, arrival: day, departure: '2027-01-04', partySize: 1, quantities: { villa: 1 }, ...options };
    return applyChange(store, demoRequest.parse({ version: 1, change: { kind: 'create', draft } }).change);
  }
  return { store, create };
}

test('conflicting email and mobile matches require a choice without merging guest identities', () => {
  const { store, create } = setup();
  assert.ok(create(guest).reference);
  const other = { name: 'Another guest', email: 'other@example.test', phone: '09172222222' };
  assert.ok(create(other).reference);
  const before = store.getState();
  const ambiguous = { ...guest, phone: '+63 917 222 2222', email: 'ZOE@example.test' };
  assert.ok(create(ambiguous).error);
  assert.equal(store.getState(), before);
  const guestId = before.guests.find(g => g.name === guest.name).id;
  assert.ok(create(ambiguous,{ guestId }).reference);
  assert.equal(store.getState().reservations[0].guestId, guestId);
  assert.deepEqual(store.getState().guests, before.guests);
});

test('missing email leaves guest and reservation linked but skips notification', () => {
  const { store, create } = setup();
  const { reference } = create({ ...guest, email: '' });
  assert.ok(reference);
  const { guests, reservations } = store.getState();
  assert.equal(guests[0].id, reservations[0].guestId);
  assert.equal(applyChange(store,{ kind: 'payment', reference, payment: { amount: 200000, reference: 'DEMO' } }).error, undefined);
  assert.equal(store.getState().communications[0].status, 'skipped');
});

test('guest note targets are exclusive and length boundaries are enforced', () => {
  const note = (target, body) => demoRequest.safeParse({ version: 1, change: { kind: 'note', target, body } }).success;
  assert.equal(note({ guestId: 'guest' }, 'A'.repeat(2000)), true);
  assert.equal(note({ reference: 'booking' }, 'A'.repeat(2001)), false);
  assert.equal(note({ guestId: 'guest', reference: 'booking' }, 'Ambiguous'), false);
  assert.equal(note({ guestId: 'guest' }, '  '), false);
});

test('escaped guest names, room names and historical fallback text survive preview and email', () => {
  const b = sampleReservations(day)[0];
  const message = makeConfirmation({ ...b, guestId: 'profile', guest: { ...guest, name: 'Zoë & <Alex>' },
    units: [{ ...b.units[0], name: 'Villa <North> & South' }] }, 'Test', 'manual', crypto.randomUUID());
  for (const mode of ['preview','email']) {
    const html = bookingEmailHtml(message, mode);
    assert.match(html, /Zoë &amp; &lt;Alex&gt;/);
    assert.match(html, /Villa &lt;North&gt; &amp; South/);
    assert.doesNotMatch(html, /<Alex>|<North>|zoe@example.test|09171111111/);
    const legacy = bookingEmailHtml({ ...message, body: 'Hi\n\nYour stay\n\nBooking reference: OLD\nLegacy <room>' }, mode);
    assert.match(legacy, /OLD<br>Legacy &lt;room&gt;/);
  }
});
