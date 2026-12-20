import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingEvents } from './booking-events.ts';

test('global history shows booking milestones across channels without private or financial details', () => {
  const entry = (message, day) => ({ message, actor: 'private@example.org', at: '2026-12-0' + day + 'T12:00:00Z',
    changes: [{ label: 'Guest', value: 'Private guest' }] });
  const records = [
    { reference: 'A', source: 'website', activity: [entry('Offline deposit recorded', 4), entry('Reservation created', 1)] },
    { reference: 'B', source: 'staff', activity: [entry('Guest checked in', 3), entry('Reservation created', 2)] },
    { reference: 'C', source: 'website', activity: [entry('Example reservation loaded', 5)] },
  ];
  const rows = bookingEvents(records);
  assert.deepEqual(rows.map(row => [row.target, row.action]), [
    ['B', 'Guest checked in'], ['B', 'New staff booking'], ['A', 'New website booking'],
  ]);
  assert.doesNotMatch(JSON.stringify(rows), /private|deposit/i);
  records[1].activity.unshift(entry('Guest checked out', 6));
  assert.deepEqual(bookingEvents(records).slice(1), rows);
});

test('website expirations keep their channel across legacy and current records', () => {
  const records = ['Entire resort hold expired', 'Website hold expired'].map((message, i) => ({
    reference: 'WEB-' + i, source: 'website', activity: [{message, at:'2026-12-20T00:00:00Z'}],
  }));
  assert.deepEqual(bookingEvents(records).map(row => row.action), ['Website hold expired', 'Website hold expired']);
});
