import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityAccess, activityQuery } from '../_shared/activity.ts';
import { permissionsForStaffRole } from '../_shared/staff-permissions.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { applyChange } from './actions.ts';
import { describeChange } from './activity.ts';

test('staff start with personal access and the three broader grants are independent', () => {
  assert.deepEqual(activityAccess(permissionsForStaffRole('reservations_staff')), []);
  assert.equal(activityAccess(permissionsForStaffRole('resort_admin')).length, 6);
  assert.deepEqual(activityAccess(['activity.view_security']), ['team', 'security']);
  assert.deepEqual(activityAccess(['activity.view_financial']), ['payments']);
  assert.deepEqual(activityAccess(['activity.view_operations']), ['reservations', 'spaces', 'settings']);
  assert.deepEqual(activityQuery({ actorId: 'other', modules: ['team'], days: -2, page: -1, module: '__proto__' }),
    { mine: false, page: 1, search: '', module: null, days: null });
});

test('changes record before and after values without copying contact or payment references', () => {
  const start = '2027-03-16';
  const store = createWorkspace(start, 'Test', false);
  function commit(change) {
    const before = store.getState();
    assert.equal(applyChange(store, change).error, undefined);
    return describeChange(change, before, store.getState());
  }
  const room = { kind: 'room', name: 'Suite', category: 'room', occupancy: 2, capacity: 2, nightlyPrice: 300000 };
  assert.equal(commit(room)[0].action, 'Created space');
  const id = store.getState().rooms[0].id;
  assert.ok(commit({ ...room, id, capacity: 3, rates: store.getState().rooms[0].rates })[0].details.includes('Units · 2 → 3'));
  const draft = { arrival: start, departure: '2027-03-17', guest: { name: 'Private guest', email: 'guest@example.com', phone: '' },
    partySize: 1, quantities: { [id]: 1 } };
  const [creation] = commit({ kind: 'create', draft });
  assert.doesNotMatch(JSON.stringify(creation), /Private guest|guest@example/);
  const reference = creation.target;
  assert.equal(reference, 'SAMPLE-001');
  assert.deepEqual(commit({ kind: 'edit', draft, reference }), []);
  const payment = { amount: 150000, reference: 'Private receipt' };
  assert.equal(commit({ kind: 'payment', reference, payment })[0].module, 'payments');
  commit({ kind: 'check-in', reference });
  const checkout = commit({ kind: 'check-out', reference, payment: { ...payment, reference: 'Private balance' } });
  assert.deepEqual(checkout.map(row => row.module), ['reservations','payments']);
  assert.doesNotMatch(JSON.stringify(checkout), /Private/);
  assert.doesNotMatch(JSON.stringify(checkout[0]), /1,500/);
  assert.deepEqual(commit({ kind: 'read-notifications' }), []);
});
