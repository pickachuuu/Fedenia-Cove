import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { systemFixture, websitePort } from './fixture.mjs';

test('mobile website checkout and private reservation requests', { timeout: 60000 }, async (t) => {
  const system = await systemFixture(t);
  const id = crypto.randomUUID();
  const website = {published:true, description:'A quiet loft by the garden.', heading:'The top floor',
    story:'Wake up facing the sea.', features:['Rain shower','Balcony'], captions:{} };
  const rooms = [
    { id, website, name: 'Loft', capacity: 2, physical: [{ id: '101', name: '101' }, { id: '102', name: '102' }], occupancy: 4, nightlyPrice: 400000 },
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
        limit: 2,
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
  const site = 'http://127.0.0.1:' + websitePort;
  const server = spawn(
    process.execPath,
    ['../../node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', websitePort],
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
  await t.test('the homepage photo reveal plays once per tab and respects reduced motion', async () => {
    const home = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
    home.setDefaultTimeout(5000);
    try {
      await home.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort());
      await home.goto(site + '/', { waitUntil: 'domcontentloaded' });
      await home.locator('.cove-intro.ready').waitFor();
      await home.mouse.wheel(0, 600);
      await home.keyboard.press('PageDown');
      await home.locator('.cove-intro.opening').waitFor();
      assert.equal(await home.evaluate(() => window.scrollY), 0);
      await home.locator('.cove-intro').waitFor({ state: 'detached' });
      await home.mouse.wheel(0, 600);
      await home.waitForFunction(() => window.scrollY > 0);
      await home.reload();
      assert.equal(await home.locator('.cove-intro').count(), 0);
      await home.evaluate(() => sessionStorage.clear());
      await home.emulateMedia({ reducedMotion: 'reduce' });
      await home.reload();
      assert.equal(await home.locator('.cove-intro').count(), 0);
      assert.equal(await home.locator('.hero-name span').first().evaluate(el => getComputedStyle(el).opacity), '1');
    } finally {
      await home.close();
    }
  });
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
      await follow('Activities', '/activities');
      await follow('Dining & Bar', '/dining');
      assert.ok(await nav.locator('.dining').evaluate(el => Math.abs(el.getBoundingClientRect().top) < innerHeight));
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
  const cached = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), 'cove:spaces:v2:' + system.origin);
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
    }, 'cove:spaces:v2:' + system.origin);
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
  // Extend the one-night default for the two-night checkout and refund scenario.
  await press(/Choose stay dates/);
  const firstNight = page.locator('[role=gridcell] [data-selected=true]').first();
  await page.locator('.arrival-key').filter({hasText:/check-in/}).waitFor();
  await firstNight.click();
  await page.locator('.arrival-key').filter({hasText:/check-out/}).waitFor();
  // Focus may reset as the calendar switches from arrival to checkout availability.
  // Choose the intended date explicitly, including stays across a month boundary.
  const arrival = await page.evaluate(() => JSON.parse(sessionStorage.getItem('guest-stay')).search.arrival);
  const checkout = new Date(Date.parse(arrival) + 2 * 86400000);
  const label = checkout.toLocaleDateString('en-US', {timeZone:'UTC',month:'long',day:'numeric',year:'numeric'});
  if (checkout.toISOString().slice(0,7) !== arrival.slice(0,7)) {
    await page.getByRole('button',{name:/Next month/i}).click();
    await page.locator('.arrival-key').filter({hasText:/check-out/}).waitFor();
  }
  await page.getByRole('gridcell').getByRole('button',{name:new RegExp(label)}).click();
  await page.locator('.stay-length',{hasText:'2 nights'}).waitFor();
  await press('Add to stay, Loft');
  await press(/View trip/);
  assert.equal(await page.getByText('Sky Bike', { exact: true }).count(), 0);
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
  await press(/View trip/);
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
  const mail = async () => (await fetch(system.origin + '/test-mail')).json();
  assert.deepEqual((await mail()).map(m => m.to), [[r.guest.email]]);
  await page.goto(site + '/manage-booking/');
  await page.getByLabel('Booking reference').fill(r.reference);
  async function requestLink(email) {
    await page.getByLabel('Booking email').fill(email);
    const response = page.waitForResponse(res => res.url() === site + '/api/demo-checkout');
    await press('Email my private link');
    assert.deepEqual(await (await response).json(), { sent: true });
    await page.getByText(/single-use link/).waitFor();
  }
  await requestLink('wrong@example.test');
  assert.equal((await mail()).length, 1);
  await requestLink(r.guest.email);
  const [, access] = await mail();
  assert.deepEqual(access.to, [r.guest.email]);
  const link = access.text.split('\n').find(line => line.startsWith(site + '/manage-booking/#'));
  assert.ok(link);
  await page.goto(link);
  await page.getByRole('heading', { name: 'Your stay' }).waitFor();
  assert.equal(new URL(page.url()).hash, '');
  const ticket = page.getByRole('complementary', { name: 'Booking summary' });
  await ticket.getByText('2 guests').waitFor();
  assert.equal(await ticket.getByRole('button').count(), 0);
  const editor = page.locator('.stay-management');
  assert.ok((await ticket.boundingBox()).y > (await editor.boundingBox()).y);
  await page.setViewportSize({ width: 1260, height: 800 });
  const controls = await editor.boundingBox();
  assert.ok((await ticket.boundingBox()).x >= controls.x + controls.width);
  await page.setViewportSize({ width: 390, height: 844 });
  await ticket.locator('.night-stamp').getByText('2', { exact: true }).waitFor();
  await page.locator('.site-header').waitFor();
  assert.equal(await page.locator('.stay-editor').getByText(r.reference).count(), 0);
  assert.equal(await page.locator('.stay-editor').getByText(/^confirmed$/i).count(), 0);
  assert.equal(await page.getByLabel('Promotion code').count(), 0);
  const payment = page.getByTitle('Payment details');
  await payment.click();
  assert.equal(await page.locator('.payment-details .amount').count(), 0);
  await payment.click();
  const details = page.getByText('Cancellation policy', { exact: true });
  await details.click();
  await page.getByText(/Cancellation cutoff/).waitFor();
  await details.click();
  await press('Edit dates and guests');
  await page.getByRole('button', { name: /Choose stay dates/ }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.selected-room').getByText('Loft').waitFor();
  await editor.getByText('Extras', { exact: true }).click();
  await page.getByText('Breakfast', { exact: true }).waitFor();
  assert.equal(await page.getByLabel('Promotion code').count(), 0);
  assert.equal(await page.getByText('Sky Bike', { exact: true }).count(), 0);
  await editor.getByText('Extras', { exact: true }).click();
  await press('Edit rooms');
  await press('Add one Loft');
  await press('Check revised price');
  await page.getByText(/Continue to hold the rooms|within the cancellation window/).waitFor();
  assert.deepEqual(await page.getByRole('row', { name: /Loft/ }).locator('td').allTextContents(), ['1', '2']);
  await press('Edit');
  await press('Edit rooms');
  await press('Remove one Loft');
  await press('Remove one Loft');
  assert.ok(await page.getByRole('button', { name: 'Check revised price' }).isDisabled());
  await press('Add to stay, Loft');
  await press('Edit dates and guests');
  assert.equal(await page.getByRole('button', { name: 'Check revised price' }).count(), 0);
  await press('Add guest');
  assert.equal(await page.getByLabel('Guests', { exact: true }).inputValue(), '3');
  await ticket.getByText('2 guests').waitFor();
  await press('Check revised price');
  await page.getByRole('heading', { name: 'Review your changes' }).waitFor();
  assert.deepEqual(await page.getByRole('row', { name: /Guests/ }).locator('td').allTextContents(), ['2', '3']);
  await press('Continue to payment');
  await page.getByRole('timer').waitFor();
  const beforeInterruption = (await system.snapshot()).reservations[0];
  await page.context().setOffline(true);
  try {
    await press('Simulate payment');
    await page.getByText(/Reconnect and refresh your booking before trying again/).waitFor();
    assert.equal(await page.getByText(/Failed to fetch/).count(), 0);
  } finally {
    await page.context().setOffline(false);
  }
  await page.reload();
  await page.getByRole('timer').waitFor();
  const resumed = (await system.snapshot()).reservations[0];
  assert.deepEqual(resumed.deposits, beforeInterruption.deposits);
  assert.equal(resumed.requests[0].payment.until, beforeInterruption.requests[0].payment.until);
  await press('Simulate decline');
  await page.getByText(/Demo payment declined/).waitFor();
  await page.reload();
  await page.getByRole('timer').waitFor();
  await press('Cancel changes');
  await page.getByText(/Changes cancelled/).waitFor();
  for (const [step, guests] of [['Remove guest', '1 guest'], ['Add guest', '3 guests']]) {
    await press('Edit dates and guests');
    await press(step);
    await press('Check revised price');
    await page.getByText('Add a message to the resort').click();
    await page.getByLabel('Message to the resort').fill('Please check');
    await press('Accept quote and submit');
    await page.locator('details[open] .quote-detail').getByText(new RegExp('· ' + guests + '$')).waitFor();
    await press('Withdraw request');
  }
  await editor.getByText('Extras', { exact: true }).click();
  await press('Add one Breakfast');
  await press('Check revised price');
  await press('Confirm changes');
  await page.getByText('Booking updated. Your changes are confirmed.').waitFor();
  const updated = (await system.snapshot()).reservations[0];
  assert.equal(updated.requests[0].status, 'approved');
  assert.equal(updated.total, r.total + 80000);
  assert.deepEqual(updated.deposits, r.deposits);
  assert.deepEqual(updated.units, r.units);
  await details.click();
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
  await page.locator('.booking-tools summary').click();
  await press('Refresh booking');
  await page.getByText('No deposit or balance is due.').waitFor();
  await page.getByText('Change · withdrawn').first().click();
  await page.locator('details[open]').getByText('Past quote ₱9,800', { exact: false }).first().waitFor();
  for (const [amount, label] of [
    [0, '₱0'],
    [100000, '₱1,000'],
    [r.deposit - 100000, '₱4,550'],
  ]) {
    if (amount) {
      await command({ kind: 'refund', payment: { amount, reference: 'MANUAL-' + amount } });
      await page.locator('.booking-tools summary').click();
      await press('Refresh booking');
    }
    await page.getByText('Refunded ' + label + ' ·', { exact: false }).waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /Additional deposit due|Balance ₱|MANUAL-/i);
  }
  await page.getByText(/Net paid ₱0/).waitFor();
  await page.goto(link);
  await page.getByRole('alert').getByText('Link expired or already used').waitFor();
  await page.getByRole('button', { name: 'Email me a new link' }).waitFor();
  assert.equal(await page.locator('.stay-editor').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
});
