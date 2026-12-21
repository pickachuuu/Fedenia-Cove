import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { systemFixture } from './fixture.mjs';
import { digest } from '../../supabase/functions/guest-checkout/manage.ts';

test('mobile website checkout and private reservation requests', { timeout: 60000 }, async (t) => {
  const system = await systemFixture(t);
  const id = crypto.randomUUID();
  const website = {published:true, description:'A quiet loft by the garden.', heading:'The top floor',
    story:'Wake up facing the sea.', features:['Rain shower','Balcony'], captions:{} };
  const rooms = [
    { id, website, name: 'Loft', capacity: 1, physical: [{ id: '101', name: '101' }], occupancy: 4, nightlyPrice: 400000 },
  ];
  const catalog = {
    included: { [id]: 1 },
    fee: 15000,
    addons: [
      {
        id: crypto.randomUUID(),
        name: 'Breakfast',
        description: 'Daily',
        enabled: true,
        amount: 20000,
        basis: 'person-night',
        rooms: [],
        limit: 1,
      },
    ],
    promotions: [],
  };
  await system.pool.query("select save_operations_demo($1,$2,0,'seed',$3)", [system.property, system.admin, { rooms }]);
  await system.pool.query("select save_operations_demo($1,$2,1,'policy',$3)", [
    system.property,
    system.admin,
    { policy: { start: 840, end: 720, cleaning: 0, catalog } },
  ]);
  const site = 'http://127.0.0.1:4695';
  const server = spawn(
    process.execPath,
    ['../../node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', '4695'],
    {
      cwd: 'apps/website',
      env: {
        ...process.env,
        PUBLIC_SUPABASE_URL: system.origin,
        PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'mock',
        DEMO_CHECKOUT_KEY: 'test-checkout',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    }
  );
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(site + '/book/')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) =>
    [site, system.origin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort()
  );
  await t.test('Services and Book Now share the ink transition on desktop and mobile', async () => {
    const nav = await browser.newPage({ reducedMotion: 'no-preference' });
    nav.setDefaultTimeout(8000);
    try {
      await nav.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort());
      await nav.addInitScript(() => {
        document.addEventListener('animationstart', event => {
          if (event.animationName === 'draw-ink' || event.animationName === 'clear-ink')
            sessionStorage.setItem(event.animationName, 'started');
        });
      });
      await nav.goto(site + '/');
      const header = await nav.locator('.site-header').elementHandle();
      async function follow(label, target) {
        await nav.evaluate(() => sessionStorage.clear());
        const menu = nav.locator('.menu-toggle');
        if (await menu.isVisible()) await menu.click();
        if (label !== 'Book Now') await nav.locator('.site-nav summary').click();
        await nav.locator('.site-nav').getByRole('link', { name: label, exact: true }).click();
        await nav.waitForURL(url => url.pathname.replace(/\/$/, '') + url.hash === target);
        await nav.waitForFunction(() => sessionStorage.getItem('clear-ink') && !document.querySelector('.page-ink[data-phase]'));
        assert.equal(await nav.evaluate(() => sessionStorage.getItem('draw-ink')), 'started');
        assert.ok(await header.evaluate(el => el === document.querySelector('.site-header')));
      }
      await follow('Manage Booking', '/manage-booking');
      await follow('Book Now', '/book');
      await nav.setViewportSize({width:390,height:844});
      await follow('Activities', '#activities');
      await follow('Dining & Bar', '#dining');
      assert.ok(await nav.locator('#dining').evaluate(el => Math.abs(el.getBoundingClientRect().top) < innerHeight));
      await nav.emulateMedia({ reducedMotion: 'reduce' });
      await nav.evaluate(() => sessionStorage.clear());
      await nav.locator('.menu-toggle').click();
      await nav.locator('.site-nav .booking-cta').click();
      await nav.waitForURL(url => url.pathname.replace(/\/$/, '') === '/book');
      assert.equal(await nav.evaluate(() => sessionStorage.getItem('draw-ink')), null);
      assert.equal(await nav.locator('.page-ink[data-phase]').count(), 0);
    } finally { await nav.close(); }
  });
  const press = (name) => page.getByRole('button', { name }).first().click();
  await page.route(system.origin+'/functions/v1/guest-availability*',route=>route.abort(),{times:1});
  await page.goto(site + '/accommodation/');
  await page.getByText(/Live accommodation details are unavailable/).waitFor();
  assert.equal(await page.locator('aside figure img').count(),3);
  await press('Retry');
  await page.getByText(website.description).waitFor();
  const cached = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), 'cove:spaces:v1:' + system.origin);
  assert.equal(cached.spaces.length, 1);
  assert.ok(!['available', 'stayPrice', 'nightly', 'prices'].some(key => key in cached.spaces[0]));
  await press('Filters');
  await page.getByRole('combobox', { name: 'Accommodation type' }).click();
  await page.getByRole('option', { name: 'Room', exact:true }).click();
  await page.getByText(website.description).waitFor();
  await page.getByRole('searchbox').fill('rain shower');
  // Hold the live response until the cached tour is visible, then simulate a staff edit.
  const endpoint = system.origin + '/functions/v1/guest-availability*';
  async function holdCatalog(update) {
    // Simulate a snapshot old enough to revalidate but still usable for display.
    await page.evaluate(key => {
      const snapshot = JSON.parse(sessionStorage.getItem(key));
      snapshot.time -= 60_000;
      sessionStorage.setItem(key, JSON.stringify(snapshot));
    }, 'cove:spaces:v1:' + system.origin);
    const gate = Promise.withResolvers();
    const sent = Promise.withResolvers();
    await page.route(endpoint, async route => {
      const response = await route.fetch();
      const body = await response.json();
      sent.resolve();
      await gate.promise;
      await route.fulfill({ response, json: { ...body, options: update(body.options) } });
    }, { times: 1 });
    return { sent: sent.promise, release: gate.resolve };
  }
  const edited = 'New terrace overlooking the garden.';
  const tour = await holdCatalog(options => options.map(room => ({
    ...room, listing: { ...room.listing, story: edited },
  })));
  await page.getByRole('link', { name: 'Explore Loft' }).click();
  await tour.sent;
  await page.getByText(website.story).waitFor();
  tour.release();
  await page.getByText(edited).waitFor();

  // The return trip restores the search immediately and drops a withdrawn listing on refresh.
  const list = await holdCatalog(() => []);
  await page.getByRole('link', { name: /All accommodation/ }).click();
  await list.sent;
  await page.getByText(website.description).waitFor();
  assert.equal(await page.getByRole('searchbox').inputValue(), 'rain shower');
  list.release();
  await page.getByText('There are no published stays at the moment.').waitFor();
  assert.equal(await page.locator('article[data-space]').count(), 0);
  await page.reload();
  await page.getByRole('link', { name: 'Explore Loft' }).click();
  await page.getByText(website.story).waitFor();
  await page.getByRole('link', { name: 'Check Availability' }).click();
  await page.getByText(website.story).waitFor();
  await page.getByText('Rain shower · Balcony').waitFor();
  await page.goto(site + '/book/');
  await page.getByText(website.description).waitFor();
  await press('Add to stay, Loft');
  const addBreakfast = page.getByRole('button', { name: 'Add one Breakfast' });
  if (await addBreakfast.isVisible()) await addBreakfast.click();
  else await page.getByLabel(/Breakfast/).fill('1');
  await page.getByText('Extra guests', { exact: false }).first().waitFor();
  const booking = await page.locator('astro-island').elementHandle();
  await page.locator('.stay-item a').first().click();
  await page.locator('.room-page').waitFor();
  await page.getByRole('link', { name: /Rooms & villas/ }).click();
  await page.locator('.room-media').waitFor();
  assert.ok(await booking.evaluate(el => el === document.querySelector('astro-island')));
  await press('Continue to booking');
  await page.getByLabel('Full name').fill('Demo Guest');
  await page.getByLabel('Email address').fill('guest@example.test');
  await page.getByLabel('Phone number').fill('09171234567');
  await press('Review booking');
  await page.getByRole('checkbox').check();
  await press('Continue to payment');
  await press('Simulate payment');
  await page.getByText('Demo booking confirmed').first().waitFor();
  const [r] = (await system.snapshot()).reservations;
  assert.equal(r.total, 910000);
  const link = crypto.randomUUID();
  await system.pool.query("select demo_guest_access($1,'issue',$2,$3,$4)", [
    system.property,
    await digest(link),
    r.reference,
    r.guest.email,
  ]);
  await page.goto(site + '/manage-booking/#' + link);
  await press('Open my reservation');
  await press('Request changes');
  await page.getByLabel('Guests', { exact: true }).fill('3');
  await press('Check revised price');
  await press('Accept quote and submit');
  await press('Withdraw request');
  await press('Request cancellation');
  await press('Submit cancellation request');
  await page.getByText('Cancellation · pending').waitFor();
  assert.equal((await system.snapshot()).reservations[0].status, 'confirmed');
  const command = async (change) => {
    const response = await fetch(system.origin + '/functions/v1/operations-demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer qa-admin' },
      body: JSON.stringify({
        version: (await system.snapshot()).version,
        change: { ...change, reference: r.reference },
      }),
    });
    const data = await response.json();
    assert.ok(data.snapshot, data.error);
    return data.snapshot.reservations[0];
  };
  const pending = (await system.snapshot()).reservations[0].requests.find((q) => q.status === 'pending');
  await command({ kind: 'review', id: pending.id, requestType: 'cancel', decision: 'approve', reason: '' });
  await press('Refresh');
  await page.getByText('No deposit or balance is due.').waitFor();
  await page.getByText('Past quote', { exact: false }).waitFor();
  for (const [amount, label] of [
    [0, '₱0'],
    [100000, '₱1,000'],
    [r.deposit - 100000, '₱4,550'],
  ]) {
    if (amount) {
      await command({ kind: 'refund', payment: { amount, reference: 'MANUAL-' + amount } });
      await press('Refresh');
    }
    await page.getByText('Refunded ' + label + ' ·', { exact: false }).waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /Additional deposit due|Balance ₱|MANUAL-/i);
  }
  await page.getByText(/Net paid ₱0/).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
});
