import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';
import { defaultTerms } from '../../supabase/functions/_shared/demo/rates.ts';
import { publicId } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { addDays } from '../../supabase/functions/_shared/demo/preview-data.ts';
import { recordRequest, summary, proposedStay } from '../../supabase/functions/_shared/demo/requests.ts';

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
  const panelType = name => page.getByRole('heading', { level: 2, name }).evaluate(el => {
    const { fontSize, fontWeight, lineHeight } = getComputedStyle(el);
    return { fontSize, fontWeight, lineHeight };
  });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await register.click();
    const top = (await register.boundingBox()).y;
    const expectedType = await panelType('Booking register');
    for (const name of ['Calendar', 'Requests (0)']) {
      const tab = page.getByRole('tab', { name, exact: true });
      await tab.click();
      await page.getByRole('tab', { name, exact: true, selected: true }).waitFor();
      assert.equal((await register.boundingBox()).y, top);
      assert.deepEqual(await panelType(name === 'Calendar' ? /availability/i : 'Guest requests'), expectedType);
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
  await press('Review');
  await page.getByRole('dialog', {name:'Cancellation request'}).getByText('Unable to travel').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'New reservation' }).count(), 0);
  await overflow();
  await page.getByRole('tab', { name: 'Changes 0' }).click();
  await page.getByText('No matching requests').waitFor();
  await press('Clear filters');
  await press('Review');
  await press('Decline');
  assert.ok(await page.getByRole('button', {name:'Confirm decline'}).isDisabled());
  await page.getByLabel(/Guest reply/).fill('Please call the front desk');
  await press('Confirm decline');
  await page.getByRole('tab', { name: 'Requests (0)' }).waitFor();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await press('View');
  await page.getByRole('dialog').getByText('Declined', { exact: true }).first().waitFor();
  await page.getByText('Please call the front desk').first().waitFor();
  assert.equal(await page.getByText(/refund|Resort Admin review required/i).count(), 0);
  await page.keyboard.press('Escape');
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

test('admins manage activities separately from guest fees and add-ons', { timeout: 40000 }, async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  await signIn(page);
  await page.getByRole('link', { name: 'Activities', exact: true }).click();
  const ride = page.getByRole('row', { name: /Sky Bike/ });
  await ride.getByText(/per ride/).waitFor();
  assert.ok((await ride.boundingBox()).height < 100);
  const panel = page.getByRole('region', {name: 'Activity catalog'});
  assert.ok((await panel.boundingBox()).height > 500);
  assert.ok((await ride.boundingBox()).y - (await panel.boundingBox()).y < 60);
  await press('Disable');
  await page.getByRole('button', { name: 'Enable', exact: true }).waitFor();
  await page.reload();
  await press('Enable');
  await page.getByRole('button', { name: 'Disable', exact: true }).waitFor();
  await press('Add activity');
  await page.getByLabel('Activity name').fill('Guided walk');
  await press('Continue');
  await page.getByLabel('Amount (PHP)', { exact: true }).fill('300');
  await press('Save item');
  await page.getByRole('row', { name: /Guided walk/ }).getByText(/per booking/).waitFor();
  await page.setViewportSize({width: 375, height: 812});
  await ride.waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const name = await ride.getByText('Sky Bike').boundingBox();
  const status = await ride.getByText('Active').boundingBox();
  assert.ok(Math.abs(name.y - status.y) < 10);
  await page.setViewportSize({width: 1280, height: 900});
  assert.equal(state.store.getState().policy.catalog.addons.find(a => a.name === 'Guided walk').category, 'activity');
  await page.goto(base + '/settings');
  await page.getByRole('tab', { name: 'Extras' }).click();
  await page.getByRole('button', { name: 'Add extra' }).waitFor();
  assert.equal(await page.getByText(/Sky Bike|Guided walk/).count(), 0);
  const { policy } = state.store.getState();
  state.store.setState({ policy: { ...policy, catalog: { ...policy.catalog, addons: [] } } });
  await page.goto(base + '/activities');
  const empty = page.getByText('No activities yet');
  await empty.waitFor();
  assert.equal(await panel.getByRole('columnheader').count(), 0);
  const add = panel.getByRole('button', { name: 'Add activity' });
  const artwork = panel.locator('[data-scene="activities"] > svg');
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const art = await artwork.boundingBox();
    const title = await empty.boundingBox();
    const button = await add.boundingBox();
    const box = await panel.boundingBox();
    assert.ok(art && art.width > 100 && button.y > title.y);
    assert.ok(Math.abs((art.y + button.y + button.height) / 2 - (box.y + box.height / 2)) < 48);
    assert.ok(Math.abs(art.x + art.width / 2 - (box.x + box.width / 2)) < 3);
    assert.ok(title.y >= art.y + art.height && title.y - art.y - art.height < 30);
  }
  assert.ok((await panel.boundingBox()).height > 650);
  await add.click();
  await page.getByLabel('Activity name').waitFor();
});

test('activity photo uses one framed print and survives a reload, replacement and removal', { timeout: 50000 }, async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors:true, reducedMotion:'reduce' });
  page.setDefaultTimeout(8000);
  await signIn(page);
  await page.goto(base + '/activities');
  const button = name => page.getByRole('button',{name,exact:true});
  const id = () => state.store.getState().policy.catalog.addons.find(a => a.name === 'Sky Bike').photoId;
  const print = button('View Sky Bike photo');
  async function save() {
    await button('Continue').click();
    await button('Save item').click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.reload();
    await button('Edit').waitFor();
  }
  let previous;
  for (const file of ['stay-interior.webp','guest-room-daylight.webp']) {
    await button('Edit').click();
    const picker = page.getByLabel('Select activity photo');
    assert.equal(await picker.getAttribute('multiple'),null);
    const chooser = page.waitForEvent('filechooser');
    await button(previous ? 'Replace' : 'Upload photo').click();
    await (await chooser).setFiles('apps/website/src/assets/' + file);
    await button('Replace').waitFor();
    await save();
    assert.ok(id() && id() !== previous);
    previous = id();
    await print.waitFor();
    await print.locator('img').evaluate(img => img.decode());
    assert.equal(await print.count(),1);
    assert.ok((await print.boundingBox()).width > (await print.boundingBox()).height);
    await print.click();
    await page.getByRole('dialog').locator('img').evaluate(img => img.decode());
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.setViewportSize({width:375,height:812});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await button('Edit').click();
  await button('Remove').click();
  await save();
  assert.equal(id(),undefined);
  assert.equal(await print.count(),0);
});

test('request review separates added rooms from unchanged details and shows the price difference', async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const stay = state.store.getState().reservations.find(r =>
    r.source === 'website' && r.arrival > state.day && r.status === 'confirmed'
  );
  const rooms = [
    ['Habagat Pool Villa',1450000], ['Coral Family Loft',630000], ['Amihan Beach Cottage',550000],
  ].map(([name,nightlyPrice],i) => ({
    id:'room'+i, name, nightlyPrice, capacity:1, occupancy:4, website:{published:true},
    physical:[{id:crypto.randomUUID(),name:'Unit '+i}],
  }));
  const slugs = ['habagat-pool-villa','coral-family-loft','amihan-beach-cottage'];
  for (const [i,room] of rooms.entries()) {
    const id = crypto.randomUUID();
    room.photoIds = [id];
    const thumbnail = new Blob([await readFile('apps/website/public/booking-concepts/'+slugs[i]+'/1-thumbnail.webp')]);
    state.photos.set(id, {thumbnail, gallery:thumbnail});
  }
  const arrival = stay.arrival;
  const departure = addDays(arrival,1);
  const bookingBase = {...stay, arrival, departure, partySize:2, terms:defaultTerms,
    schedule:{kind:'overnight',start:840,end:720}, total:1450000, deposit:725000,
    units:[{type:rooms[0].id,name:rooms[0].name,nightlyPrice:1450000}],
    deposits:[{...stay.deposits[0],amount:1450000}]};
  const original = summary(bookingBase,1450000);
  const input = {arrival,departure,partySize:2,selection:{},
    quantities:Object.fromEntries(rooms.map(room=>[publicId(room.id),1]))};
  const data = {rooms, reservations:[bookingBase],policy:state.store.getState().policy};
  const {proposed,error} = proposedStay(data,input,state.day,bookingBase);
  assert.equal(error,undefined);
  const { booking } = recordRequest(bookingBase, {
    id: crypto.randomUUID(), status: 'pending', type: 'modify',input,
    at: new Date().toISOString(), original, proposed, reason: '',
  }, 'Website guest');
  state.store.setState({ rooms, reservations: [booking] });
  await signIn(page);
  await page.goto(base + '/reservations?view=requests');
  const row = page.getByRole('row').filter({hasText:booking.reference});
  await row.getByText('+₱11,800.00', {exact:true}).waitFor();
  const dialog = page.getByRole('dialog', {name:'Change request'});
  assert.equal(await dialog.count(), 0);
  await row.getByText(booking.guest.name, {exact:true}).click();
  await dialog.getByRole('columnheader', {name:'Before'}).waitFor();
  await dialog.getByRole('columnheader', {name:'After'}).waitFor();
  for (const [label, counts] of [
    ['Habagat Pool Villa', ['1', '1']],
    ['Coral Family Loft', ['0', '1']],
    ['Amihan Beach Cottage', ['0', '1']],
    ['Total rooms', ['1', '3']],
  ]) {
    const cells = dialog.getByRole('row').filter({ hasText: label }).locator('td');
    assert.deepEqual((await cells.allTextContents()).slice(-2), counts);
  }
  await dialog.getByText('Habagat Pool Villa').waitFor();
  assert.equal(await dialog.getByText('Pending',{exact:true}).count(),0);
  assert.equal(await dialog.locator('img').count(),3);
  await dialog.getByRole('button',{name:'View Habagat Pool Villa photos'}).click();
  const gallery = page.getByRole('dialog',{name:'Habagat Pool Villa'});
  await gallery.locator('img').evaluate(img=>img.decode());
  await page.keyboard.press('Escape');
  await gallery.waitFor({state:'hidden'});
  const opened = page.waitForEvent('popup');
  await dialog.getByRole('link', {name:new RegExp(booking.reference)}).click();
  const record = await opened;
  await record.getByRole('heading',{name:'Booking terms'}).waitFor({timeout:5000});
  await record.close();
  await dialog.getByText('Rooms available').waitFor();
  await dialog.getByText('−₱14,500.00').waitFor();
  await dialog.getByText('₱26,300.00', {exact:true}).waitFor();
  await dialog.getByText('₱11,800.00', {exact:true}).waitFor();
  assert.equal(await dialog.getByText(/Check-in/).count(), 0);
  assert.equal(await dialog.getByText(/Additional deposit/).count(), 0);
  assert.equal(await dialog.locator('[aria-expanded]').count(), 0);
  await dialog.getByText('+₱11,800.00', { exact: true }).waitFor();
  await dialog.getByText('Balance if approved').waitFor();
  assert.equal(await dialog.getByLabel(/Guest reply/).count(), 0);
  for (const [width, height] of [[1280, 720], [1000, 720], [375, 812], [320, 812]]) {
    await page.setViewportSize({ width, height });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    for (const name of ['Approve changes', 'Decline']) {
      const visible = await dialog.getByRole('button', {name, exact: true}).evaluate(button => {
        const rect = button.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight;
      });
      assert.ok(visible, name + ' should be visible without scrolling at ' + width);
    }
  }
  await dialog.getByRole('button', {name:'Close',exact:true}).click();
  // Refresh on open must catch inventory and price changes after the queue loaded.
  const otherStay = {...bookingBase, reference:'OTHER',units:[{type:rooms[1].id,name:rooms[1].name,nightlyPrice:630000}]};
  state.store.setState({reservations:[booking,otherStay]});
  await row.getByRole('button', {name:'Review'}).click();
  await dialog.getByText(/Only 0 Coral Family Loft/).waitFor();
  assert.ok(await dialog.getByRole('button', {name:'Approve changes'}).isDisabled());
  await page.keyboard.press('Escape');
  state.store.setState({reservations:[booking], rooms:rooms.map((room,i)=>i===1 ? {...room,nightlyPrice:730000} : room)});
  await row.getByRole('button', {name:'Review'}).click();
  await dialog.getByRole('button', {name:'Send revised quote'}).waitFor();
  await dialog.getByText('₱27,300.00', {exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Approve changes'}).count(),0);
  await page.keyboard.press('Escape');
  state.store.setState({rooms});
  await page.getByRole('button', {name: 'Filters', exact: true}).click();
  await page.getByRole('button', {name: 'Hide filters'}).click();
  await row.getByRole('button', {name:'Review'}).press('Enter');
  assert.equal(await dialog.getByText('Booking terms').count(), 0);
  await dialog.getByRole('button', {name:'Add reply'}).click();
  await dialog.getByLabel(/Guest reply/).fill('Please contact reception.');
  await dialog.getByRole('button', {name:'Decline',exact:true}).click();
  await dialog.getByRole('button', {name:'Back',exact:true}).click();
  assert.equal(await dialog.getByLabel(/Guest reply/).inputValue(), 'Please contact reception.');
  assert.equal(await dialog.getByRole('button', { name: 'Decline' }).isEnabled(), true);
  assert.equal(await dialog.getByText('Request history').count(), 0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name:'Keep editing'}).click();
  assert.equal(await dialog.getByLabel(/Guest reply/).inputValue(), 'Please contact reception.');
});

test('front desk verifies a held extension in Requests', async t => {
  const { state, close } = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ignoreHTTPSErrors:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const {applyChange}=await import('../../supabase/functions/operations-demo/actions.ts');
  const {quantitiesForUnits}=await import('../../supabase/functions/_shared/demo/preview-data.ts');
  const sample=state.store.getState().reservations.find(r=>r.status==='confirmed' && !r.wholeResort &&
    r.units.length===1 && !r.checkedOutAt && (!r.schedule || r.schedule.kind==='overnight'));
  const stay={...sample,checkedInAt:new Date().toISOString(),requests:[],total:1,deposit:1,deposits:[]};
  state.store.setState({reservations:[stay]});
  const draft={guest:stay.guest,partySize:stay.partySize,arrival:stay.arrival,departure:addDays(stay.departure,1),
    schedule:stay.schedule,quantities:quantitiesForUnits(stay.units),expectedArrivalMinutes:stay.expectedArrivalMinutes};
  assert.equal(applyChange(state.store,{kind:'edit',reference:stay.reference,draft}).error,undefined);
  assert.equal(state.store.getState().reservations[0].departure,stay.departure);
  await signIn(page);
  await page.goto(base+'/reservations?view=requests');
  await page.getByRole('button',{name:'Review',exact:true}).click();
  await page.getByLabel('Verified payment reference').fill('DESK-12345');
  await page.getByRole('button',{name:'Record payment and extend'}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  const updated=state.store.getState().reservations[0];
  assert.equal(updated.departure,draft.departure);
  assert.equal(updated.deposits[0].paymentReference,'DESK-12345');
});
