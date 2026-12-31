import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { simulate } from './engine.mjs';
import { audit } from './audit.mjs';
import { resort } from './resort.mjs';

const options = { seed: 42, start: '2027-12-22', days: 7, demand: 22 };
test('reset only removes named outputs and leaves local tools and unrelated files alone', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'fc-simulation-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const output = join(cwd, '.simulation', 'output');
  const runtime = join(cwd, '.simulation', 'runtime');
  mkdirSync(output, { recursive: true });
  mkdirSync(runtime);
  writeFileSync(join(runtime, 'keep'), 'fixture');
  for (const name of ['catalog.html', 'report.json', '90days-evidence.json', 'browser.log', 'notes.txt']) {
    writeFileSync(join(output, name), 'fixture');
  }
  for (let i = 0; i < 2; i++)
    execFileSync(process.execPath, [resolve('tests/simulation/run.mjs'), 'reset'], { cwd });
  assert.deepEqual(readdirSync(output), ['notes.txt']);
  assert.equal(readFileSync(join(runtime, 'keep'), 'utf8'), 'fixture');
});

test('all rooms have a physical inventory and complete local image variants', () => {
  const { rooms, photos } = resort(options.start);
  assert.equal(new Set(rooms.map((r) => r.id)).size, 20);
  assert.equal(new Set(rooms.flatMap((r) => r.physical.map((u) => u.id))).size, 50);
  for (const r of rooms) assert.ok(r.photoIds.length && r.photoIds.every((id) => photos[id]));
});

test('replay preserves action order, expected receipts and totals across the holiday week', async () => {
  const first = await simulate(options);
  const second = await simulate(options);
  assert.deepEqual(first.journal, second.journal);
  assert.deepEqual(first.expected, second.expected);
  assert.deepEqual(audit(first).issues, []);
  assert.deepEqual(audit(first), audit(second));
  for (const key of [
    'closures',
    'expired',
    'declines',
    'retries',
    'returning',
    'extensions',
    'noShows',
    'checkOuts',
    'cancelled',
    'unavailable',
  ])
    assert.ok(
      first.activity.some((row) => row[key] > 0),
      key,
    );
  assert.notDeepEqual(first.activity, (await simulate({ ...options, seed: 43 })).activity);
});

test('independent checks reject wrong balances, double credits, lost reservations, overlaps and missing notices', async () => {
  const data = await simulate(options);
  for (const [pattern, mutate] of [
    [/Total or deposit/, (_, r) => r.total++],
    [/Guest details differ/, (_, r) => (r.guest = { ...r.guest, email: 'wrong@example.test' })],
    [/Attempt totals differ/, (s) => s.activity[0].attempts++],
    [/Duplicate or blank receipt/, (_, r) => r.deposits.push(r.deposits[0])],
    [/Missing reservation/, (s) => s.reservations.pop()],
    [
      /Overlap including cleaning/,
      (s, r) =>
        (s.rooms.find((room) => room.id === r.units[0].type).blocks = [
          {
            unitId: r.units[0].assignment.unitId,
            arrival: r.departure,
            departure: r.departure,
            startMinute: r.schedule.end,
            endMinute: r.schedule.end + 1,
            reason: 'Simulated cleaning conflict',
          },
        ]),
    ],
    [
      /confirmation count/,
      (s) => {
        s.messages = s.messages.filter((m) => m.kind !== 'confirmation');
      },
    ],
  ]) {
    const copy = structuredClone(data);
    mutate(
      copy,
      copy.reservations.find((r) => r.status === 'confirmed' && r.deposits.length),
    );
    assert.match(audit(copy).issues.join('\n'), pattern);
  }
});
