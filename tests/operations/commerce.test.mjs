import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';
import { recordRequest, summary } from '../../supabase/functions/_shared/demo/requests.ts';

test('admin manages extras, reviews requests and exports a filtered report', { timeout: 50000 }, async (t) => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    reducedMotion: 'reduce',
    viewport: { width: 375, height: 812 },
  });
  page.setDefaultTimeout(6000);
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const overflow = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await signIn(page);
  await page.goto(base + '/settings');
  await page.getByRole('tab', { name: 'Extras' }).click();
  await press('Add extra');
  await page.getByLabel('Add-on name').fill('Extra bed');
  await press('Continue');
  await page.getByLabel('Amount (PHP)', { exact: true }).fill('550');
  await press('Save item');
  await page.getByText(/Extra bed · Per booking/).waitFor();
  assert.equal(state.store.getState().policy.catalog.addons.find(a => a.name === 'Extra bed').amount, 55000);
  assert.equal(await page.getByRole('button', { name: 'Create promotion' }).count(), 0);
  await page.getByRole('tab', { name: 'Promotions' }).click();
  await press('Create promotion');
  await page.getByLabel('Promotion code').fill('demo');
  await press('Continue');
  await press('Continue');
  await press('Save item');
  await page.getByText('DEMO', { exact: true }).waitFor();
  await page.getByText('Active', { exact: true }).waitFor();
  await press('Disable');
  await page.getByText('Disabled', { exact: true }).waitFor();
  await press('Enable');
  await page.getByText('Active', { exact: true }).waitFor();
  assert.equal(state.store.getState().policy.catalog.addons.find(a => a.name === 'Extra bed').amount, 55000);
  await overflow();
  await page.goto(base + '/reservations');
  const register = page.getByRole('tab', { name: 'Register', exact: true });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await register.click();
    const top = (await register.boundingBox()).y;
    for (const name of ['Calendar', 'Requests (0)']) {
      const tab = page.getByRole('tab', { name, exact: true });
      await tab.click();
      await page.getByRole('tab', { name, exact: true, selected: true }).waitFor();
      assert.equal((await register.boundingBox()).y, top);
    }
  }
  await page.getByText('No guest requests yet').waitFor();
  await page.getByRole('tab', { name: 'All requests 0' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'New reservation' }).count(), 0);
  await overflow();
  const { reservations } = state.store.getState();
  const r = reservations.find((v) => v.source === 'website' && v.arrival > state.day && v.status === 'confirmed');
  const { booking } = recordRequest(
    r,
    {
      id: crypto.randomUUID(),
      status: 'pending',
      type: 'cancel',
      at: new Date().toISOString(),
      original: summary(r, 0),
      reason: 'Unable to travel',
    },
    'Guest',
  );
  state.store.setState({ reservations: reservations.map((x) => (x === r ? booking : x)) });
  await page.goto(base + '/reservations');
  await page.getByRole('tab', { name: 'Requests (1)' }).click();
  await page.getByText('Unable to travel').waitFor();
  assert.equal(await page.getByRole('button', { name: 'New reservation' }).count(), 0);
  await overflow();
  await page.getByRole('tab', { name: 'Changes 0' }).click();
  await page.getByText('No matching requests').waitFor();
  await press('Clear filters');
  await page.getByLabel(/Guest reply/).fill('Please call the front desk');
  await press('Decline');
  await page.getByRole('tab', { name: 'Requests (0)' }).waitFor();
  await page.getByText(/· Declined ·/).waitFor();
  assert.equal(await page.getByText(/refund|Resort Admin review required/i).count(), 0);
  assert.equal(state.store.getState().reservations.find(item => item.reference === r.reference).status, 'confirmed');
  state.reportMode = 'error';
  await page.goto(base + '/reports');
  await page.getByText('Couldn’t load reports').waitFor();
  await page.setViewportSize({ width: 1220, height: 1050 });
  const filterCard = page.getByRole('radio', { name: 'Today', exact: true }).locator('../..');
  assert.ok((await filterCard.boundingBox()).height < 350);
  state.reportMode = 'legacy';
  await press('Retry');
  await page.getByRole('heading', { name: 'Daily occupancy' }).waitFor();
  state.reportMode = 'current';
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText('Reservation overview').waitFor();
  await overflow();
  await page.getByRole('radio', { name: 'Today', exact: true }).click();
  assert.equal(await page.getByRole('radio', { name: 'Today', exact: true }).getAttribute('aria-checked'), 'true');
  await page.getByText('Reservation records').waitFor();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).first().click(),
  ]);
  assert.match(download.suggestedFilename(), /Overview.csv/);
  const overview = await readFile(await download.path(), 'utf8');
  assert.match(overview, /Stay date/);
  assert.match(overview, /RevPAR PHP/);
  await page.getByText('Stay date', { exact: true }).first().click();
  await page.getByRole('option', { name: 'Payment date' }).click();
  await page.getByText('Payment date', { exact: true }).first().waitFor();
  await page.getByRole('heading', { name: 'Payment transactions' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Daily occupancy' }).count(), 0);
  await overflow();
});

test('admin records an external refund and exports the corresponding payment and cancellation', async (t) => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  await signIn(page);
  const booking = state.store
    .getState()
    .reservations.find((b) => b.arrival > state.day && b.status === 'confirmed' && b.deposits.length);
  await page.goto(base + '/reservations?reference=' + booking.reference);
  const button = (root, name) => root.getByRole('button', { name, exact: true });
  await button(page, 'More actions').click();
  await page.getByRole('menuitem', { name: 'Cancel reservation' }).click();
  await page.getByText('Unspecified', { exact: true }).first().click();
  await page.getByRole('option', { name: 'Duplicate booking' }).click();
  await button(page.getByRole('alertdialog'), 'Cancel reservation').click();
  await button(page, 'Record refund').click();
  await page.getByLabel('Refund reference').fill('PRIVATE-REFUND');
  await button(page.getByRole('dialog'), 'Record refund').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(state.changes, ['cancel', 'refund']);
  await page.goto(base + '/reports');
  async function exportTable(from, to, heading, expected) {
    await page.getByText(from, { exact: true }).first().click();
    await page.getByRole('option', { name: to }).click();
    const table = page.getByRole('heading', { name: heading, exact: true }).locator('../..');
    await table.getByRole('cell', { name: expected, exact: true }).first().waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), button(table, 'Export CSV').click()]);
    const contents = await readFile(await download.path(), 'utf8');
    assert.ok(contents.includes(booking.reference) && contents.includes(to) && contents.includes(expected));
    assert.ok(!contents.includes('PRIVATE-REFUND') && !contents.includes(booking.guest.name));
  }
  await exportTable('Stay date', 'Payment date', 'Payment transactions', 'Refund');
  await exportTable('Payment date', 'Cancellation date', 'Cancellations', 'Duplicate booking');
  assert.equal(await page.getByText('Cancellation rate',{exact:true}).count(), 0);
  const [overview] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', {name:'Export CSV'}).first().click(),
  ]);
  assert.doesNotMatch(await readFile(await overview.path(),'utf8'), /Cancellation rate/);
});

test('staff can book and edit Sky Bike rides without catalog setup', { timeout: 40000 }, async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const press = name => page.getByRole('button', { name, exact: true }).first().click();
  await signIn(page);
  await press('New reservation');
  await press('Continue');
  await press('Add Guest Room');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Sky Bike/).fill('2');
  await press('Continue');
  await dialog.getByLabel('Lead guest').fill('Sample Rider');
  await press('Review');
  await dialog.getByText(/Sky Bike · 2 ×/).waitFor();
  await press('Create reservation');
  await page.waitForURL(url => url.pathname === '/reservations');
  const booking = state.store.getState().reservations.find(r => r.guest.name === 'Sample Rider');
  assert.equal(booking.adjustments[0].total, 100000);
  await page.goto(base + '/reservations?reference=' + booking.reference);
  await press('Edit reservation');
  await press('Edit Spaces');
  await dialog.getByLabel(/Sky Bike/).fill('1');
  await press('Review');
  await dialog.getByText(/Sky Bike · 1 ×/).waitFor();
  await press('Save changes');
  await dialog.waitFor({ state: 'hidden' });
  const updated = state.store.getState().reservations.find(r => r.reference === booking.reference);
  assert.equal(updated.total, booking.total - 50000);
  assert.equal(updated.deposit, booking.deposit - 25000);
});
