import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { guestCatalog } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { sampleListings } from '../../supabase/functions/_shared/demo/listing-defaults.ts';
import { systemFixture, websitePort } from './fixture.mjs';

// Disposable PostgreSQL and loopback-only Edge Functions, with captured email.
export async function visitPreview(t) {
  const system = await systemFixture(t);
  const prices = {
    'amihan-beach-cottage': [0, 2500, 4],
    'pearl-garden-room': [4200, 3000, 2],
    'habagat-pool-villa': [14500, 8500, 6],
    'coral-family-loft': [6800, 0, 4],
    'sunset-cove-villa': [8900, 0, 4],
    'bougainvillea-suite': [5300, 0, 2],
  };
  const rooms = Array.from(guestCatalog, ([id, slug]) => {
    const [night, day, occupancy] = prices[slug];
    const name = slug.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    const photoIds = sampleListings.find(item => item.slug === slug).photos.map(index => {
      const photo = crypto.randomUUID();
      system.concepts.set(photo, slug + '/' + (index + 1));
      return photo;
    });
    return {
      id, name, occupancy, capacity: 1, physical: [{id: crypto.randomUUID(), name: name + ' 1'}],
      category: !night ? 'cottage' : slug.endsWith('villa') ? 'villa' : 'room',
      nightlyPrice: night * 100, cleaning: 60, photoIds,
      rates: [
        ...(night ? [{kind:'overnight', price:night * 100, start:840, end:720}] : []),
        ...(day ? [{kind:'day', price:day * 100, start:480, end:1020}] : []),
      ],
    };
  });
  rooms.sort((a, b) => a.nightlyPrice - b.nightlyPrice);
  await system.pool.query("select save_operations_demo($1,$2,0,'seed',$3)", [system.property,system.admin,{rooms}]);
  const site = 'http://127.0.0.1:' + websitePort;
  const server = spawn(process.execPath, ['../../node_modules/astro/bin/astro.mjs','dev','--host','127.0.0.1','--port',websitePort], {
    cwd:'apps/website', stdio:'inherit',
    env:{ ...process.env, PUBLIC_SUPABASE_URL:system.origin, PUBLIC_SUPABASE_PUBLISHABLE_KEY:'mock', DEMO_CHECKOUT_KEY:'test-checkout' },
  });
  t.after(() => server.kill());
  return { ...system, site, server };
}

if (import.meta.main) {
  const cleanup = [];
  try {
    const { server } = await visitPreview({after: fn => cleanup.unshift(fn)});
    for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => server.kill());
    await once(server, 'exit');
  } finally {
    for (const fn of cleanup) await fn();
  }
}
