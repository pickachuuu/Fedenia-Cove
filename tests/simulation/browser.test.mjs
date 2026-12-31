import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { manilaToday, addDays } from '../../apps/website/src/lib/booking-preview.ts';
import { publicId } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { reviewRoom } from '../system/booking-picker.mjs';
import { price } from './audit.mjs';
import { startPreview } from './local.mjs';

test(
  'mobile checkout for a new listing reaches the staff reservation with one deposit',
  { timeout: 60000 },
  async (t) => {
    const { db, ui, site } = await startPreview(t, true);
    const url = site + '/accommodation/';
    for (let n = 0; n < 100; n++) {
      if (
        await fetch(url)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(100);
    }
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const errors = [];
    const open = async (options, origins) => {
      const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
      page.setDefaultTimeout(8500);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) =>
        origins.includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
      );
      return page;
    };
    const page = await open({ viewport: { width: 390, height: 844 } }, [site, db.origin, 'http://' + db.local]);
    const room = (await db.snapshot()).rooms.find((r) => r.name === 'Pearl Garden Room · Terrace');
    const press = (name) => page.getByRole('button', { name }).first().click();
    await page.goto(url);
    const card = page.locator('#' + publicId(room.id));
    await card.waitFor();
    assert.equal(await page.locator('article[data-overnight]').count(), 20);
    const photo = card.locator('img').first();
    await photo.scrollIntoViewIfNeeded();
    await photo.evaluate((img) => img.decode());
    await card.locator('[data-book]').click();
    const arrival = addDays(manilaToday(), 4);
    const departure = addDays(arrival, 2);
    await reviewRoom(page, { offset: 4, nights: 2 });
    await press('Continue to checkout');
    const name = 'Simulation Guest';
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Email address').fill('guest@example.test');
    await page.getByLabel('Phone number').fill('09171234567');
    await press('Review booking');
    await page.getByRole('checkbox').check();
    await press('Continue to payment');
    await press('Simulate payment');
    await page.getByText('Demo booking confirmed').first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const { reservations } = await db.snapshot();
    assert.equal(reservations.length, 1);
    const [stay] = reservations;
    const { total, deposit } = price({ arrival, departure, quantity: 1, nightly: room.nightlyPrice });
    assert.deepEqual(
      [stay.status, stay.arrival, stay.departure, stay.total],
      ['confirmed', arrival, departure, total],
    );
    assert.deepEqual(
      stay.units.map((u) => u.type),
      [room.id],
    );
    assert.deepEqual(
      stay.deposits.map((p) => p.amount),
      [deposit],
    );
    const staff = await open({ ignoreHTTPSErrors: true }, [ui.base]);
    await ui.signIn(staff);
    await staff.goto(ui.base + '/reservations');
    await staff.getByRole('searchbox', { name: 'Search reservations' }).fill(name);
    await staff.getByRole('row', { name }).click();
    await staff.getByRole('heading', { name }).waitFor();
    for (const text of [room.name, stay.reference, 'Partially paid']) {
      await staff.getByText(text).filter({ visible: true }).first().waitFor();
    }
    assert.deepEqual(errors, []);
  },
);
