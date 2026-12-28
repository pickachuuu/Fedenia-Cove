import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activeBooking, begins, commitments, dayOnly, ends, matchesRate, nights, ratesFor,
  validExpectedArrival, validSchedule,
} from '../_shared/demo/preview-data.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';

test('preview reservations and repeat visits fit the published rates and physical inventory', () => {
  const { rooms, reservations } = createWorkspace('2035-12-27', 'Preview', true).getState();
  const visits = reservations.filter(r => r.schedule?.kind === 'day');
  assert.ok(visits.some(r => r.checkedOutAt));
  assert.ok(visits.some(r => !r.checkedOutAt && activeBooking(r)));
  assert.ok(reservations.some(r => r.units.length > 1 && nights(r) > 0));

  for (const room of rooms) {
    assert.ok(ratesFor(room).length, room.name);
    for (const unit of room.physical) {
      const spans = commitments(room, unit.id, reservations);
      for (let i = 1; i < spans.length; i++) {
        assert.ok(spans[i - 1].end <= spans[i].start, unit.name);
      }
    }
  }
  for (const r of reservations) {
    assert.ok(validSchedule(r) && validExpectedArrival(r.schedule, r.expectedArrivalMinutes), r.reference);
    let total = 0;
    let capacity = 0;
    for (const line of r.units) {
      const room = rooms.find(item => item.id === line.type);
      const rate = ratesFor(room).find(item => matchesRate(item, r));
      assert.ok(rate, r.reference);
      if (dayOnly(room)) assert.equal(r.arrival, r.departure);
      assert.equal(line.ratePrice, rate.price);
      total += rate.price * (nights(r) || 1);
      capacity += room.occupancy;
      if (activeBooking(r)) {
        assert.ok(room.physical.some(unit => unit.id === line.assignment.unitId));
        assert.equal(line.assignment.from, begins(r));
        assert.equal(line.assignment.until, ends(r));
      }
    }
    assert.ok(r.partySize <= capacity);
    assert.equal(r.total, total, r.reference);
    assert.equal(r.deposit, Math.round(total / 2));
    const paid = r.deposits.reduce((sum, payment) => sum + payment.amount, 0);
    if (activeBooking(r)) assert.equal(paid >= r.deposit, r.status === 'confirmed', r.reference);
    if (r.checkedOutAt) assert.equal(paid, total);
  }
});

test('a late departure does not overlap another demo arrival after check-in time', t => {
  t.mock.method(Date, 'now', () => Date.parse('2035-12-27T18:00:00+08:00'));
  const { reservations } = createWorkspace('2035-12-27', 'Preview', true).getState();
  assert.ok(reservations.some(r => r.checkedInAt && !r.checkedOutAt && r.departure === '2035-12-27'));
});
