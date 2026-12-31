import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { simulate } from './engine.mjs';
import { catalog, publish, write, reset, readEvidence } from './report.mjs';
import { isolated, localTools, persist, preparePreview, preview } from './local.mjs';

const suites = {
  browser: ['tests/simulation/browser.test.mjs'],
  stress: [
    'tests/simulation/stress.test.mjs',
    'tests/database/booking.test.mjs',
    'tests/database/checkout.test.mjs',
    'tests/database/payment-references.test.mjs',
  ],
  payments: ['tests/system/payments.test.mjs'],
  failures: [
    'tests/system/api.test.mjs',
    'tests/system/continuity.test.mjs',
    'tests/database/edge-flow.test.mjs',
    'tests/database/backup.test.mjs',
    'tests/database/monitor.test.mjs',
  ],
};

function suite(name) {
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...suites[name]], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  const output = (result.stdout ?? '') + (result.stderr ?? '');
  console.log(output);
  console.log('Transcript:', write(name + '.log', output));
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(name + ' failed');
}

function integer(value, min, max, key) {
  if (!/^\d+$/.test(value) || +value < min || +value > max)
    throw Error(key + ' must be an integer from ' + min + ' to ' + max);
  return +value;
}
async function main() {
  const mode = process.argv[2];
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      start: { type: 'string' },
      days: { type: 'string' },
      seed: { type: 'string' },
      demand: { type: 'string' },
      staff: { type: 'boolean' },
      memory: { type: 'boolean' },
    },
  });
  const allowed = {
    run: ['start', 'days', 'seed', 'demand', 'memory'],
    seed: ['start'],
    smoke: ['memory'],
    preview: ['staff'],
  };
  for (const key of Object.keys(values))
    if (!allowed[mode]?.includes(key)) throw Error('Unsupported --' + key + ' for ' + mode);
  localTools();
  if (Object.hasOwn(suites, mode)) return suite(mode);
  if (mode === 'reset') {
    reset();
    console.log('Removed simulation outputs only.');
    return;
  }
  if (mode === 'audit') {
    if (!existsSync('.simulation/output/evidence.json'))
      throw Error('Run simulation:smoke or a simulation first.');
    return publish(readEvidence());
  }
  if (mode === 'preview') return isolated((t) => preview(t, values.staff));
  const start = values.start ?? '2027-12-22';
  if (
    !/^20\d\d-\d\d-\d\d$/.test(start) ||
    !Number.isFinite(Date.parse(start)) ||
    new Date(start).toISOString().slice(0, 10) !== start
  )
    throw Error('Use a real YYYY-MM-DD start date between 2000 and 2099.');
  if (mode === 'seed') return catalog(start);
  if (!['run', 'smoke'].includes(mode))
    throw Error('Use an npm simulation script. See docs/resort-simulation.md.');
  const options = {
    start,
    days: integer(values.days ?? (mode === 'smoke' ? '7' : '30'), 1, 90, 'days'),
    seed: integer(values.seed ?? '42', 0, 4294967295, 'seed'),
    demand: integer(values.demand ?? '22', 2, 60, 'demand'),
  };
  console.log('Simulation', options);
  if (mode === 'smoke' && !values.memory) await isolated((t) => preparePreview(t));
  const result = values.memory ? await simulate(options) : await isolated((t) => persist(t, options, simulate));
  catalog(start);
  write('evidence.json', result);
  publish(result);
}

main().catch((error) => {
  console.error(error);
  if (String(error).includes('initdb') || String(error).includes('pg_ctl'))
    console.error('Check PG_BIN and local PostgreSQL permissions. For virtual runs you can pass -- --memory.');
  process.exitCode = 1;
});
