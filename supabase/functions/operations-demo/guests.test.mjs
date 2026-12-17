import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRequest } from '../_shared/demo/commands.ts';
import { matchesGuest, sameContact } from '../_shared/demo/preview-data.ts';
import { staffSnapshot } from '../_shared/demo/snapshot.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { allowed, applyChange } from './actions.ts';
import { describeChange } from './activity.ts';

const arrival = '2027-03-12';
const guest = { name: 'Casey Guest', phone: '0917 123 4567', email: 'casey@example.test' };
const draft = { guest, arrival, departure: '2027-03-13', partySize: 2, quantities: { suite: 1 } };
function fixture() {
  const store = createWorkspace(arrival, 'Test staff', false);
  store.setState({ rooms: [{ id: 'suite', name: 'Suite', occupancy: 2, capacity: 4, nightlyPrice: 400000 }] });
  function save(change) {
    return applyChange(store, demoRequest.parse({ version: 1, change }).change);
  }
  return { save, state: store.getState };
}

test('contact suggestions normalize Philippine numbers and email, never blank fields or names alone', () => {
  for (const phone of ['+63 917 123 4567', '639171234567', '09171234567']) {
    assert.ok(sameContact(guest, { phone, email: '' }));
    assert.ok(matchesGuest(guest, phone));
  }
  assert.ok(sameContact(guest, { phone: '', email: ' CASEY@example.test ' }));
  assert.equal(sameContact({ ...guest, phone: '', email: '' }, { ...guest, phone: '', email: '' }), false);
});

test('profiles are created on success only, require explicit duplicate choice and keep booking contacts independent', () => {
  const { save, state } = fixture();
  const create = data => save({ kind: 'create', draft: { ...draft, ...data } });
  assert.ok(create({ partySize: 8 }).error);
  assert.ok(create({ guestId: 'another-property' }).error);
  assert.equal(state().guests.length, 0);
  const { reference } = create({ note: 'Arrival request' });
  assert.ok(reference);
  const id = state().guests[0].id;
  assert.ok(create({}).error);
  assert.ok(create({ guestId: id }).reference);
  assert.equal(state().guests.length, 1);
  assert.ok(create({ separateGuest: true }).reference);
  assert.equal(state().guests.length, 2);
  assert.equal(save({ kind: 'guest-edit', id, guest: { ...guest, name: 'Updated' } }).error, undefined);
  assert.equal(save({ kind: 'edit', reference, draft: { ...draft, guest: { ...guest, name: 'Booking only' } } }).error, undefined);
  assert.deepEqual(state().reservations.filter(r => r.guestId === id).map(r => r.guest.name), [guest.name, 'Booking only']);
  assert.equal(state().guests.find(g => g.id === id).name, 'Updated');
  assert.equal(state().notes[0].reference, reference);
});

test('notes stay scoped and out of audit summaries and unauthorized snapshots', () => {
  const { save, state } = fixture();
  const { reference } = save({ kind: 'create', draft });
  const guestId = state().guests[0].id;
  for (const target of [{ guestId }, { reference }]) {
    const change = { kind: 'note', target, body: 'Confidential' };
    const before = state();
    assert.equal(allowed(change, 'custom', ['reservations.view', 'guests.view']), false);
    assert.equal(save(change).error, undefined);
    assert.doesNotMatch(JSON.stringify(describeChange(change, before, state())), /Confidential/);
  }
  assert.ok(save({ kind: 'note', target: { guestId: 'unknown' }, body: 'X' }).error);
  assert.equal(staffSnapshot(state(), 1, ['guests.view', 'guests.notes.view']).notes.length, 1);
  assert.equal(staffSnapshot(state(), 1, ['reservations.view', 'reservations.notes.view']).notes[0].reference, reference);
  assert.doesNotMatch(JSON.stringify(staffSnapshot(state(), 1, ['calendar.view'])), /Confidential|Casey|casey@/);
  assert.equal(allowed({ kind: 'create', draft: { ...draft, note: 'test' } }, 'custom', ['reservations.view','reservations.create']), false);
});

test('confirm once on threshold, skip absent email, keep immutable history and reject duplicate resends', () => {
  const { save, state } = fixture();
  const { reference } = save({ kind: 'create', draft: { ...draft, guest: { ...guest, email: '' } } });
  const pay = (amount, receipt) => save({ kind: 'payment', reference, payment: { amount, reference: receipt } });
  pay(100000, 'A');
  assert.equal(state().communications.length, 0);
  pay(100000, 'B');
  pay(100000, 'C');
  assert.equal(state().communications.length, 1);
  assert.equal(state().communications[0].status, 'skipped');
  const send = { kind: 'confirmation', reference, id: crypto.randomUUID() };
  assert.ok(save(send).error);
  save({ kind: 'edit', reference, draft });
  assert.equal(save(send).error, undefined);
  assert.ok(save(send).error);
  assert.equal(allowed(send, 'custom', ['reservations.view', 'communications.view']), false);
  assert.equal(staffSnapshot(state(), 1, ['reservations.view']).communications.length, 0);
  assert.equal(state().communications[0].recipient, guest.email);
  assert.equal(state().communications[1].recipient, '');
  save({ kind: 'cancel', reference });
  assert.ok(save({ ...send, id: crypto.randomUUID() }).error);
});

test('exclusive bookings generate one automatic confirmation on creation or qualifying edit', () => {
  for (const deposit of [0, 100000]) {
    const { save, state } = fixture();
    const exclusive = { ...draft, quantities: {}, wholeResort: { total: 400000, deposit } };
    const { reference } = save({ kind: 'create', draft: exclusive });
    assert.equal(state().communications.length, deposit ? 0 : 1);
    const edit = { kind: 'edit', reference, draft: { ...exclusive, wholeResort: { total: 400000, deposit: 0 } } };
    assert.equal(save(edit).error, undefined);
    assert.equal(save(edit).error, undefined);
    assert.equal(state().communications.length, 1);
    assert.equal(state().communications[0].origin, 'automatic');
  }
});

test('sample guests have contacts, linked stays, notes and a simulated confirmation', () => {
  const state = createWorkspace(arrival, 'Test', true).getState();
  assert.ok(state.reservations.every(item => state.guests.some(profile => profile.id === item.guestId)));
  assert.ok(state.reservations.filter(item => item.guestId === state.guests[0].id && item.checkedOutAt).length >= 2);
  assert.ok(state.guests.every(profile => profile.email.endsWith('@example.test') && profile.phone));
  const ari = state.guests.find(profile => profile.name === 'Ari Gomez');
  assert.ok(state.notes.some(note => note.guestId === ari.id));
  assert.deepEqual(state.communications.map(message => [message.guestId, message.recipient, message.status, message.origin]),
    [[ari.id, ari.email, 'simulated', 'manual']]);
  const empty = createWorkspace(arrival, 'Test', false).getState();
  assert.deepEqual([empty.guests, empty.notes, empty.communications], [[], [], []]);
});

test('returning sample guests have paid, completed stays after profile creation', () => {
  const { guests, reservations } = createWorkspace(arrival, 'Test', true).getState();
  const past = reservations.filter(item => item.checkedOutAt);
  const returning = new Set(past.map(item => item.guestId));
  assert.ok(returning.size >= 10 && returning.size < guests.length);
  assert.ok(returning.has(guests.find(guest => guest.name === 'Ari Gomez').id));
  assert.equal(new Set(reservations.map(item => item.reference)).size, reservations.length);
  for (const stay of past) {
    assert.ok(guests.find(guest => guest.id === stay.guestId).createdAt <= stay.deposits[0].at);
    assert.ok(stay.checkedInAt < stay.checkedOutAt && stay.departure < arrival);
    assert.equal(stay.deposits.reduce((sum, payment) => sum + payment.amount, 0), stay.total);
  }
});

test('confirmed edits create one snapshot per material change and keep the first confirmation', () => {
  const { save, state } = fixture();
  const { reference } = save({ kind: 'create', draft });
  const edit = fields => save({ kind: 'edit', reference, draft: { ...draft, ...fields } });
  assert.equal(save({ kind: 'payment', reference, payment: { amount: 200000, reference: 'PRIVATE' } }).error, undefined);
  const original = state().communications[0];
  assert.equal(edit({ guest: { ...guest, name: 'Corrected' } }).error, undefined);
  assert.equal(state().communications.length, 1);
  const revised = { partySize: 1, departure: '2027-03-14' };
  assert.equal(edit(revised).error, undefined);
  assert.equal(edit(revised).error, undefined);
  assert.equal(state().communications.length, 2);
  const update = state().communications[0];
  assert.equal(update.kind, 'update');
  assert.equal(update.status, 'simulated');
  assert.match(update.subject, /^Booking update/);
  assert.match(update.body, /Guests: 2 → 1/);
  assert.match(update.body, /Departure: .* → /);
  assert.doesNotMatch(update.body, /PRIVATE/);
  assert.equal(edit({ ...revised, partySize: 2 }).error, undefined);
  assert.equal(state().communications.length, 3);
  assert.equal(state().communications[1], update);
  assert.equal(state().communications[2], original);
  assert.notEqual(state().communications[0].id, update.id);
});

test('cancellation creates a separate notice once, without payment or refund statements', () => {
  const { save, state } = fixture();
  const { reference } = save({ kind: 'create', draft });
  save({ kind: 'payment', reference, payment: { amount: 200000, reference: 'PRIVATE' } });
  assert.equal(save({ kind: 'cancel', reference }).error, undefined);
  assert.ok(save({ kind: 'cancel', reference }).error);
  const [notice, original] = state().communications;
  assert.equal(state().communications.length, 2);
  assert.equal(original.kind, 'confirmation');
  assert.equal(notice.kind, 'cancellation');
  assert.equal(notice.status, 'simulated');
  assert.equal(notice.recipient, guest.email);
  assert.match(notice.body, /has been cancelled/);
  assert.match(notice.body, /Original arrival/);
  assert.doesNotMatch(notice.body, /PRIVATE|refund|balance|paid|confirmed/i);
});

test('pending bookings skip invalid cancellation addresses and no-shows do not create mail', () => {
  for (const kind of ['cancel', 'no-show']) {
    const { save, state } = fixture();
    const { reference } = save({ kind: 'create', draft: { ...draft, guest: { ...guest, email: '' } } });
    assert.equal(save({ kind, reference }).error, undefined);
    assert.deepEqual(state().communications.map(m => m.status), kind === 'cancel' ? ['skipped'] : []);
  }
});
