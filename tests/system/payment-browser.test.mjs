import { reviewRoom } from './booking-picker.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium, webkit } from 'playwright';
import { paymentFixture } from './payment-fixture.mjs';
import { websitePort } from './fixture.mjs';
import { startFixture, signIn, staffIdentity, base } from '../operations/ui-fixture.mjs';

for (const engine of [chromium, webkit]) test(
  engine.name() + ' hosted checkout recovers after storage and network failures and appears in staff payments',
  { timeout: 60000 },
  async (t) => {
    const system = await paymentFixture(t, staffIdentity);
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
          PUBLIC_PAYMONGO_MODE: 'test',
          DEMO_CHECKOUT_KEY: '',
        },
        stdio: ['ignore', 'ignore', 'inherit'],
      }
    );
    t.after(() => server.kill());
    for (let count = 0; count < 100; count++) {
      if (
        await fetch(site + '/book/')
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: engine === chromium ? { width: 390, height: 844 } : {width:1440,height:900}, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://checkout.paymongo.com')
        return route.fulfill({ contentType: 'text/html', body: 'Test checkout' });
      return [site, system.origin].includes(url.origin) ? route.continue() : route.abort();
    });
    const press = (name) => page.getByRole('button', { name }).first().click();
    await page.goto(site + '/book/');
    await page.locator('[data-book]').first().click();
    await reviewRoom(page);
    await press('Continue to checkout');
    await page.getByLabel('Full name').fill('Demo Guest');
    await page.getByLabel('Email address').fill('guest@example.test');
    await page.getByLabel('Phone number').fill('09171234567');
    await press('Review booking');
    await page.getByRole('checkbox').check();
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'fedenia-paymongo-test') {
          Storage.prototype.setItem = write;
          throw new DOMException('Storage full', 'QuotaExceededError');
        }
        write.call(this, key, value);
      };
    });
    await press('Continue to secure payment');
    await page.getByRole('alert').filter({hasText:/browser storage/i}).waitFor({timeout:2500});
    assert.equal((await system.sessions()).length,0);
    assert.equal((await system.snapshot()).reservations.length,0);
    await press('Continue to secure payment');
    await page.waitForURL('https://checkout.paymongo.com/**');
    const [session] = await system.sessions();
    await page.route('**/functions/v1/booking-checkout', route => route.abort(), {times:1});
    await page.goto(session.attributes.success_url);
    await page.getByRole('alert').filter({hasText:/couldn’t verify/}).waitFor();
    await press('Check booking status');
    await page.getByRole('heading', { name: 'Checking payment' }).waitFor();
    assert.equal((await system.snapshot()).reservations[0].status, 'pending');
    await system.webhook(system.event(session, system.paid('pay_mobile', session.attributes.line_items[0].amount)));
    await page.getByRole('heading', { name: 'Test booking confirmed' }).waitFor();
    await page.reload();
    await page.getByText(/Test booking credit/).waitFor();
    assert.equal((await system.snapshot()).reservations[0].deposits.length, 1);
    assert.equal((await system.sessions()).length,1);
    assert.deepEqual(errors, []);
    const { close } = await startFixture(system);
    t.after(close);
    const staff = await browser.newPage({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
    staff.setDefaultTimeout(8500);
    await staff.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort()
    );
    await signIn(staff);
    await staff.goto(base + '/reservations');
    await staff.getByRole('tab', { name: 'Payments', exact: true }).click();
    await staff
      .getByText(/pay_mobile/)
      .first()
      .waitFor();
    assert.equal(await staff.getByText('Provider fees').count(), 0);
    await staff.setViewportSize({ width: 375, height: 800 });
    await staff.getByRole('tab', { name: 'Payments', exact: true }).waitFor();
    assert.ok(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
);
