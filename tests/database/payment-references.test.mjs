import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluster } from './cluster.mjs';

test('concurrent receipt claims are atomic and isolated by property', async (t) => {
  const { pool } = await cluster(t);
  const property = (await pool.query('select id from properties')).rows[0].id;
  const other = crypto.randomUUID();
  await pool.query("insert into properties values ($1,'Other','Asia/Manila')", [other]);
  const save = (id, version, bookings) =>
    pool
      .query('select save_operations_demo($1,$2,$3,$4,$5) as saved', [
        id,
        crypto.randomUUID(),
        version,
        version === 0 ? 'seed' : 'payment',
        { reservations: bookings, guests: version === 0 ? [{id:'guest'}] : [] },
      ])
      .then((r) => r.rows[0].saved);
  const booking = (reference, receipt) => ({
    reference,
    guestId: 'guest',
    deposits: receipt ? [{ amount: 10000, paymentReference: receipt }] : [],
  });
  assert.ok(await save(property, 0, [booking('A'), booking('B')]));
  const a = booking('A', ' BANK-123 '),
    b = booking('B', 'bank-123');
  const winners = await Promise.all([save(property, 1, [a]), save(property, 1, [b])]);
  assert.equal(winners.filter(Boolean).length, 1);
  const [winner, loser] = winners[0] ? [a, b] : [b, a];
  // Even retrying the losing write with a fresh version cannot double-credit the receipt.
  await assert.rejects(save(property, 2, [loser]), { code: '23505' });
  assert.ok(await save(other, 0, [loser]));
  assert.ok(await save(property, 2, [{ ...winner, status: 'confirmed' }]));
  await assert.rejects(save(property, 3, [booking(winner.reference)]), { code: '23514' });
  const race = await Promise.allSettled(
    ['C', 'D'].map((reference) =>
      pool.query('insert into operations_demo.reservations(property_id,reference,record) values ($1,$2,$3)', [
        property,
        reference,
        booking(reference, 'concurrent'),
      ])
    )
  );
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(race.find((r) => r.status === 'rejected').reason.code, '23505');
  const result = await pool.query(
    "select sum(jsonb_array_length(record->'deposits')) as count from operations_demo.reservations where property_id=$1",
    [property]
  );
  assert.equal(Number(result.rows[0].count), 2);
});
