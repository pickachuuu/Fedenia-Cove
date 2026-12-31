import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright';
import { base, signIn, startFixture } from './ui-fixture.mjs';

test('Settings embeds a published room photo when the first thumbnail is missing', async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const id = crypto.randomUUID();
  const thumbnail = readFileSync('apps/website/public/booking-concepts/pearl-garden-room/1-thumbnail.webp');
  state.photos.set(id, { thumbnail: new Blob([thumbnail], { type: 'image/webp' }) });
  const room = {
    id: crypto.randomUUID(), name: 'Garden Annex', website: { published: true },
    physical: [{ id: crypto.randomUUID(), name: '101' }], nightlyPrice: 420000,
    capacity: 1, occupancy: 4, photoIds: [crypto.randomUUID(), id],
  };
  state.store.setState({ rooms: [...state.store.getState().rooms, room] });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 }, reducedMotion: 'reduce', ignoreHTTPSErrors: true,
  });
  page.setDefaultTimeout(8000);
  await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  await signIn(page);
  await page.goto(base + '/settings');
  await page.getByRole('tab', {name:'Email'}).click();
  await page.getByRole('button', {name:'Preview email'}).click();
  const frame = page.frameLocator('iframe[title="Sample guest email"]');
  const image = frame.locator('img[src^="data:image/webp"]');
  await image.waitFor();
  assert.equal(await image.getAttribute('src'), 'data:image/webp;base64,' + thumbnail.toString('base64'));
  await frame.getByText(room.name).waitFor();
  assert.equal(await frame.locator('img').count(), 3);
  assert.deepEqual(state.sends, []);
});
