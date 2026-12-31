import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemFixture } from '../system/fixture.mjs';
import { publicId } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { seedDatabase } from './local.mjs';
import { guest, nextDate } from './resort.mjs';
import { price } from './audit.mjs';

test('desk and guest HTTP writers contend for one physical room across ten dates', async (t) => {
  const db = await systemFixture(t);
  const start = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const {
    data: { rooms },
  } = await seedDatabase(db, start);
  const room = rooms[0];
  assert.equal(room.capacity, 1);
  const base = db.origin + '/functions/v1/';
  const send = async (website, body) => {
    const res = await fetch(base + (website ? 'guest-checkout' : 'operations-demo'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(website ? { 'X-Demo-Key': 'test-checkout' } : { Authorization: 'Bearer qa-session' }),
      },
      body: JSON.stringify(body),
    });
    const result = await res.json();
    assert.ok(res.status === 200 || (website && res.status === 409), JSON.stringify(result));
    return result;
  };
  for (let n = 1; n <= 10; n++) {
    const arrival = nextDate(start, n),
      departure = nextDate(start, n + 1);
    const { version } = await db.snapshot();
    const { total, deposit } = price({ arrival, departure, quantity: 1, nightly: room.nightlyPrice });
    const contenders = Array.from({ length: 12 }, (_, i) => {
      const person = guest(100 * n + i);
      return i % 2
        ? () =>
            send(false, {
              version,
              change: {
                kind: 'create',
                draft: {
                  arrival,
                  departure,
                  partySize: 1,
                  quantities: { [room.id]: 1 },
                  guest: person,
                  separateGuest: true,
                },
              },
            })
        : () =>
            send(true, {
              action: 'hold',
              token: crypto.randomUUID(),
              accepted: true,
              arrival,
              departure,
              partySize: 1,
              guest: person,
              total,
              deposit,
              lines: [{ id: publicId(room.id), quantity: 1, nightly: room.nightlyPrice, start: 840, end: 720 }],
            });
    });
    const results = await Promise.all((n % 2 ? contenders : contenders.reverse()).map((run) => run()));
    const winners = results.filter((r) => r.reference);
    assert.equal(winners.length, 1);
    assert.equal(results.filter((r) => r.error).length, 11);
    const snapshot = await db.snapshot();
    const [saved] = snapshot.reservations.filter((r) => r.arrival === arrival);
    assert.equal(snapshot.reservations.length, n);
    assert.equal(snapshot.guests.length, n);
    assert.equal(saved.reference, winners[0].reference);
    assert.equal(saved.units[0].assignment.unitId, room.physical[0].id);
    assert.equal(saved.total, total);
    assert.equal(snapshot.version, version + 1);
  }
});
