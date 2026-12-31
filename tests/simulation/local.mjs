import assert from 'node:assert/strict';
import { existsSync, openAsBlob } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cluster } from '../database/cluster.mjs';
import { nextDate, resort } from './resort.mjs';

export function localTools() {
  const pg = resolve('.simulation/runtime/postgres/bin');
  const deno = resolve('.simulation/runtime/deno');
  if (!process.env.PG_BIN && existsSync(pg + '/pg_ctl')) process.env.PG_BIN = pg;
  if (!process.env.DENO_BIN && existsSync(deno)) process.env.DENO_BIN = deno;
  process.env.ASTRO_TELEMETRY_DISABLED = '1';
  process.env.NEXT_TELEMETRY_DISABLED = '1';
}

export async function isolated(task) {
  const cleanup = [];
  try {
    return await task({ after: (fn) => cleanup.push(fn) });
  } finally {
    const failures = [];
    for (const fn of cleanup)
      try {
        await fn();
      } catch (e) {
        failures.push(e);
      }
    if (failures.length) throw new AggregateError(failures, 'Fixture cleanup failed');
  }
}

export async function seedDatabase(db, start) {
  const data = resort(start);
  for (const [id, path] of Object.entries(data.photos)) db.concepts?.set(id, path);
  let version = 0;
  async function save(action, changes) {
    const result = await db.pool.query('select save_operations_demo($1,$2,$3,$4,$5) as ok', [
      db.property,
      db.admin,
      version,
      action,
      changes,
    ]);
    assert.equal(result.rows[0].ok, true, 'Database conflict at version ' + version);
    version++;
  }
  await save('seed', { rooms: data.rooms });
  await save('policy', { policy: data.policy });
  return { data, save };
}

// Batch the day's mutations, then independently read the persisted simulation for auditing.
// The HTTP suites exercise individual transactions and concurrent writers in real time.
export async function persist(t, options, simulate) {
  const { pool } = await cluster(t);
  const property = (await pool.query('select id from properties')).rows[0].id;
  const admin = crypto.randomUUID();
  await pool.query('insert into auth.users(id) values ($1)', [admin]);
  const { save } = await seedDatabase({ pool, property, admin }, options.start);
  let previous = {};
  const run = await simulate(options, async (state) => {
    const changes = {};
    for (const key of ['rooms', 'reservations', 'guests', 'communications', 'notifications']) {
      const old = new Set(previous[key]);
      changes[key] = state[key].filter((row) => !old.has(row));
    }
    await save('simulation', changes);
    previous = state;
  });
  const { rows } = await pool.query('select read_operations_demo($1,$2) as snapshot', [property, admin]);
  const saved = rows[0].snapshot;
  assert.equal(saved.version, options.days + 2);
  for (const key of ['rooms', 'guests', 'reservations', 'communications', 'notifications'])
    assert.equal(saved[key].length, previous[key].length, 'Persisted ' + key + ' count');
  return {
    ...run,
    postgres: true,
    rooms: saved.rooms,
    reservations: saved.reservations,
    messages: saved.communications.map(({ reference, kind, origin, status }) => ({
      reference,
      kind,
      origin,
      status,
    })),
  };
}

export async function preparePreview(t, staff = false) {
  process.env.TEST_WEBSITE_PORT ??= '4795';
  const { systemFixture, websitePort } = await import('../system/fixture.mjs');
  const ui = staff ? await import('../operations/ui-fixture.mjs') : null;
  const db = await systemFixture(t, ui?.staffIdentity);
  const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const { data } = await seedDatabase(db, today);
  const arrival = nextDate(today, 3);
  const found = new Set();
  for (const nights of [0, 2]) {
    const params = new URLSearchParams({ arrival, departure: nextDate(arrival, nights) });
    const response = await fetch(db.origin + '/functions/v1/guest-availability?' + params);
    assert.equal(response.status, 200);
    for (const item of (await response.json()).options) {
      if (found.has(item.id)) continue;
      assert.ok(item.available > 0 && item.photos.length > 0);
      found.add(item.id);
      const photo = new URL(item.photos[0].thumbnail);
      assert.equal(photo.host, db.local);
      assert.equal(photo.protocol, 'http:');
      const thumb = await fetch(photo, { redirect: 'error' });
      assert.equal(thumb.status, 200);
      assert.equal(thumb.headers.get('content-type'), 'image/webp');
      await thumb.arrayBuffer();
    }
  }
  assert.equal(found.size, data.rooms.length);
  console.log('Verified 20 listings and thumbnail responses through the local guest API.');
  return { db, ui, websitePort };
}

export async function startPreview(t, staff) {
  const { db, ui, websitePort } = await preparePreview(t, staff);
  if (ui) {
    const desk = await ui.startFixture(db);
    t.after(desk.close);
    // Staff photo requests use the UI fixture's local media store. Both channels
    // refer to the same existing WebPs, including photos shared across tiers.
    desk.state.store.setState({ rooms: (await db.snapshot()).rooms });
    const galleries = new Map();
    for (const [id, path] of db.concepts) {
      if (!galleries.has(path)) {
        const files = {};
        for (const size of ['card', 'thumbnail', 'gallery']) {
          files[size] = await openAsBlob('apps/website/public/booking-concepts/' + path + '-' + size + '.webp', {
            type: 'image/webp',
          });
        }
        galleries.set(path, files);
      }
      desk.state.photos.set(id, galleries.get(path));
    }
    console.log('Local staff fixture:', ui.base + '/login', '· staff@example.test / mock-only-test-password');
  }
  const server = spawn(
    process.execPath,
    ['../../node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', websitePort],
    {
      cwd: 'apps/website',
      stdio: 'inherit',
      env: {
        ...process.env,
        PUBLIC_SUPABASE_URL: db.origin,
        PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'mock',
        DEMO_CHECKOUT_KEY: 'test-checkout',
        PUBLIC_PAYMONGO_MODE: '',
        PUBLIC_BOOKING_URL: '',
        VERCEL_ENV: 'development',
        env: 'development',
        ENV: 'development',
      },
    },
  );
  t.after(() => server.kill());
  return { server, db, ui, site: 'http://127.0.0.1:' + websitePort };
}

export async function preview(t, staff) {
  const { server, db, site } = await startPreview(t, staff);
  const stop = () => server.kill();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  console.log('Fictional inventory only · ' + site + '/accommodation/ · Ctrl+C to discard');
  console.log('Captured fictional mail:', db.origin + '/test-mail');
  const [code, signal] = await once(server, 'exit');
  if (code && !signal) throw Error('Website preview exited with code ' + code);
}
