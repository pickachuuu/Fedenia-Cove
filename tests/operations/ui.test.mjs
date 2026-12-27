import { addDays } from '../../supabase/functions/_shared/demo/preview-data.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';

const pages = {
  '/': 'Dashboard', '/reservations': 'Reservations', '/calendar': 'Reservations',
  '/accommodations': 'Spaces', '/guests': 'Guests', '/settings': 'Resort settings',
  '/team': 'Team', '/activity': /Activity log|My activity/,
};
const button = (root,name) => root.getByRole('button',{name,exact:true}).first();
const phone = {width:375,height:812};
const desktop = {width:1440,height:900};

for (const engine of (process.env.UI_BROWSERS || 'chromium').split(',')) {
  test(engine, { timeout:180000 }, async t => {
    const {state,close} = await startFixture();
    t.after(close);
    const browser = await ({chromium,firefox,webkit})[engine].launch({timeout:20000});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport:desktop, ignoreHTTPSErrors:true, reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(new URL(page.url()).pathname + ' ' + error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const go = async path => {
      // Let Next finish route prefetches before replacing the page in WebKit.
      if (engine === 'webkit') await page.waitForLoadState('networkidle');
      await page.goto(base+path);
      await page.getByRole('heading',{level:1,name:pages[path]}).waitFor();
    };
    await t.test('Protected route redirects, admin signs in',async () => {
      await page.goto(base+'/guests');
      await page.getByRole('button',{name:'Sign in'}).waitFor();
      assert.equal(new URL(page.url()).pathname,'/login');
      await signIn(page);
      await page.getByRole('heading',{name:'Dashboard'}).waitFor();
    });
    await t.test('Authenticated dashboard reload succeeds without a sign-in redirect', async () => {
      const response = await page.reload();
      assert.equal(response.status(), 200);
      assert.equal(response.request().redirectedFrom(), null);
      assert.equal(new URL(page.url()).pathname, '/');
      await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    });
    await t.test('Review overnight cottage bookings without changing inventory', async () => {
      const { reservations } = state.store.getState();
      const cottage = reservations.find(r => r.units[0].type === 'cottage-1' && r.arrival >= state.day && r.status === 'confirmed');
      const legacy = { ...cottage, departure: addDays(cottage.arrival, 1), schedule: undefined };
      state.store.setState({ reservations: reservations.map(r => r === cottage ? legacy : r) });
      try {
        await go('/reservations');
        const review = page.getByRole('tab', { name: /Needs relocation/ });
        await review.click();
        await page.getByText(/Arrange a sleeping space/).waitFor();
        assert.ok(await page.getByText(/Cottage/).count());
        await page.getByRole('tab', { name: /All bookings/ }).click();
        assert.deepEqual(state.changes, []);
      } finally {
        state.store.setState({ reservations });
      }
      await go('/');
    });
    await t.test('Connection details and continuity links stay inside Profile', async () => {
      const health = page.getByRole('link', {name:'System health'});
      const sync = page.getByText(/^Connected ·/);
      assert.equal(await health.count(), 0);
      assert.equal(await sync.count(), 0);
      await page.getByRole('button',{name:'Profile',exact:true}).click();
      await sync.waitFor();
      assert.equal(await health.getAttribute('href'), '/continuity');
      assert.equal(await page.getByRole('link',{name:'Daily list'}).getAttribute('href'), '/daily-list');
      await page.keyboard.press('Escape');
      await health.waitFor({state:'hidden'});
    });
    await t.test('Admin pages load without document overflow',async () => {
      const problems = [];
      for (const path of Object.keys(pages)) {
        await go(path);
        if (path === '/calendar') assert.equal(new URL(page.url()).searchParams.get('view'),'calendar');
        if (path === '/settings') await button(page,'Save settings').waitFor();
        for (const width of [320,375,768,1440]) {
          await page.setViewportSize({width,height:850});
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (overflow > 1) problems.push({path,width,overflow});
        }
      }
      assert.deepEqual(problems,[]);
    });
    await t.test('Empty reservation panels fill the available page height after resize', async () => {
      const { reservations } = state.store.getState();
      state.store.setState({ reservations: [] });
      try {
        await go('/reservations');
        for (const [tab, title] of [['Register', 'No reservations yet'], ['Requests', 'No guest requests yet']]) {
          await page.getByRole('tab', { name: new RegExp('^' + tab) }).click();
          await page.getByText(title, { exact: true }).waitFor();
          for (const viewport of [phone, { width: 820, height: 1024 }, { width: 1260, height: 800 }]) {
            await page.setViewportSize(viewport);
            await page.waitForFunction(() => {
              const card = document.querySelector('[role="region"] [data-scene]')?.closest('[role="region"]');
              if (!card) return false;
              const inset = parseFloat(getComputedStyle(card.closest('section')).paddingBottom);
              return Math.abs(card.getBoundingClientRect().bottom + window.scrollY + inset - document.documentElement.clientHeight) < 2;
            });
          }
        }
      } finally {
        state.store.setState({ reservations });
        await page.setViewportSize(desktop);
      }
    });
    await t.test('Guest changes keep Overview mounted and reset private note drafts', async () => {
      await go('/guests');
      const cells = page.locator('tbody tr > :first-child');
      const profile = page.getByRole('region', {name:'Guest profile'});
      const name = profile.getByRole('heading', {level:2});
      await cells.first().click();
      const overview = await profile.getByRole('tab', {name:'Overview', selected:true}).elementHandle();
      const first = await name.innerText();
      await cells.nth(1).click();
      await profile.getByRole('heading', {name:first, exact:true}).waitFor({state:'hidden'});
      assert.notEqual(await name.innerText(), first);
      assert.ok(await overview.evaluate(tab => tab.isConnected && tab.getAttribute('aria-selected') === 'true'));
      await profile.getByRole('tab', {name:'Notes'}).click();
      const note = profile.getByPlaceholder('Add an internal note');
      await note.fill('Private draft for guest two');
      await cells.first().click();
      await profile.getByRole('heading', {name:first, exact:true}).waitFor();
      await profile.getByRole('tab', {name:'Notes', selected:true}).waitFor();
      assert.equal(await note.inputValue(), '');
    });
    await t.test('Switching bookings keeps the active tab mounted and isolates note drafts', async () => {
      await go('/reservations');
      const cells = page.locator('tbody tr > :first-child');
      const details = page.locator('#reservation-details');
      await cells.nth(0).click();
      const summary = details.getByRole('tab', {name:'Summary', selected:true});
      const original = await summary.elementHandle();
      const reference = await details.locator('p').first().innerText();
      await cells.nth(1).click();
      assert.equal(await original.evaluate(el => el.isConnected && el.getAttribute('aria-selected') === 'true'), true);
      assert.notEqual(await details.locator('p').first().innerText(), reference);
      await details.getByRole('tab', {name:'Notes'}).click();
      const note = details.getByPlaceholder('Add an internal note');
      await note.fill('Draft for the second booking');
      await cells.nth(0).click();
      await details.getByRole('tab', {name:'Notes', selected:true}).waitFor();
      assert.equal(await note.inputValue(), '');
    });
    await t.test('Scrolling over a calendar guest name moves the page', async () => {
      await go('/calendar');
      const guest = page.locator('button[data-booking-reference] [title]').first();
      await guest.hover();
      const start = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 240);
      await page.waitForFunction(y => window.scrollY > y, start);
    });
    await t.test('Day view shows timed stays, cleaning and closures without widening the page', async () => {
      const { reservations, rooms } = state.store.getState();
      const room = rooms[0];
      const block = { id:'timed', unitId:room.physical.at(-1).id, arrival:state.day, departure:state.day,
        startMinute:420, endMinute:480, reason:'Door repair', units:1, kind:'maintenance' };
      state.store.setState({rooms:[{...room, blocks:[...room.blocks ?? [],block]},...rooms.slice(1)]});
      const visit = (reference, start, end) => ({
        ...reservations[0], reference, arrival: state.day, departure: state.day,
        schedule: { kind: 'hourly', start, end }, units: [{ ...reservations[0].units[0], cleaning: 30 }],
      });
      state.store.setState({ reservations: [visit('MORNING', 540, 720), visit('PARALLEL', 570, 690), visit('AFTERNOON', 750, 900), ...reservations] });
      try {
        await go('/calendar');
        await page.locator('button:has(time[aria-current="date"])').click();
        const table = page.getByRole('table', { name: 'Hourly availability by accommodation' });
        await table.waitFor();
        const repair = table.locator('[title*="Door repair"]');
        await repair.waitFor();
        const morning = table.locator('[data-booking-reference="MORNING"]');
        const afternoon = table.locator('[data-booking-reference="AFTERNOON"]');
        const a = await morning.boundingBox();
        const b = await afternoon.boundingBox();
        assert.equal(a.x, b.x);
        const parallel = await table.locator('[data-booking-reference="PARALLEL"]').boundingBox();
        assert.ok(parallel.x >= a.x + a.width + 2, 'Simultaneous stays have separate columns');
        assert.ok(parallel.y > a.y);
        await table.getByRole('rowheader', { name: 'All day' }).waitFor();
        const region = page.getByRole('region', { name: /Hourly availability/ });
        const axis = table.locator('tbody tr:last-child th');
        assert.equal(await axis.locator('div').count(), 24);
        assert.ok(await region.evaluate(el => el.scrollHeight <= el.clientHeight));
        const left = (await axis.boundingBox()).x;
        await region.evaluate(el => { el.scrollLeft = 75; });
        assert.ok(Math.abs((await axis.boundingBox()).x - left) < 1);
        const repairBox = await repair.boundingBox();
        assert.ok(Math.abs(a.height - repairBox.height * 3) < 2);
        assert.ok(Math.abs(b.y - a.y - a.height * 7 / 6) < 1);
        assert.equal(await table.locator('[title^="Cleaning until"]').count(), 3);
        assert.match(await table.innerText(), /Maintenance/);
        const expand = table.getByRole('button', {name:/^Expand /}).first();
        const type = (await expand.getAttribute('aria-label')).slice(7);
        await expand.click();
        const collapse = page.getByRole('button', {name: new RegExp('^Collapse ' + type)}).first();
        await collapse.waitFor();
        await button(page,'Week').click();
        await table.waitFor({state:'detached'});
        await collapse.click();
        await button(page,'Day').click();
        await expand.waitFor();
        await button(page,'Next day').click();
        await morning.waitFor({state:'detached'});
        await button(page,'Today').click();
        await morning.waitFor();
        await page.setViewportSize(phone);
        assert.ok(await region.evaluate(el => el.scrollHeight <= el.clientHeight));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await button(page,'Week').click();
        await table.waitFor({state:'detached'});
        await button(page,'Day').click();
        await morning.waitFor();
      } finally {
        state.store.setState({ reservations, rooms });
        await page.setViewportSize(desktop);
      }
    });
    // Leave room for both new stays and the desktop reassignment.
    state.store.setState(({ reservations }) => ({
      reservations: reservations.filter(r => r.status !== 'pending' || !r.units.some(unit => unit.type === 'guest-room')),
    }));
    await t.test('Keyboard opens and dismisses creation, dirty form keeps draft or discards',async () => {
      await go('/');
      const open = button(page,'New reservation');
      await open.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await open.click();
      await button(dialog,'Continue').click();
      await button(dialog,'Add Guest Room').click();
      await button(dialog,'Remove Guest Room').press('Escape');
      await button(page,'Keep editing').click();
      await button(dialog,'Remove Guest Room').waitFor();
      assert.ok(await button(dialog,'Remove Guest Room').isEnabled());
      await button(dialog,'Cancel').click();
      await button(page,'Discard changes').click();
      await dialog.waitFor({state:'hidden'});
      assert.deepEqual(state.changes,[]);
    });
    for (const viewport of [desktop,phone]) {
      await t.test('Create and reload a reservation at '+viewport.width+'px',async () => {
        await page.setViewportSize(viewport);
        await go('/');
        const name = 'Test Guest '+viewport.width;
        await button(page,'New reservation').click();
        const dialog = page.getByRole('dialog');
        await button(dialog,'Continue').click();
        await button(dialog,'Add Guest Room').click();
        await button(dialog,'Continue').click();
        await dialog.getByLabel('Lead guest').fill(name);
        await dialog.getByLabel('Email (optional)').fill('stub'+viewport.width+'@example.test');
        await dialog.getByLabel(/Reservation note/).fill('Internal test note');
        await button(dialog,'Review').click();
        await button(dialog,'Create reservation').waitFor();
        assert.match(await dialog.innerText(),/₱4,200\.00/);
        assert.match(await dialog.innerText(),/₱2,100\.00/);
        await button(dialog,'Create reservation').click();
        await dialog.waitFor({state:'hidden'});
        const s = state.store.getState();
        const saved = s.reservations.filter(b=>b.guest.name===name);
        assert.equal(saved.length,1);
        assert.equal(saved[0].status,'pending');
        assert.ok(saved[0].units[0].assignment.unitId);
        assert.ok(s.notes.some(n=>n.reference===saved[0].reference && n.body==='Internal test note'));
        assert.ok(s.guests.some(g=>g.id===saved[0].guestId && g.name===name));
        await page.waitForURL(url=>url.pathname==='/reservations');
        if (viewport === desktop) {
          await page.goto(base+'/reservations?reference='+saved[0].reference);
          const assigned = page.getByRole('region',{name:'Room assignment',exact:true});
          const room = saved[0].units[0].assignment.name;
          await assigned.getByText(room,{exact:true}).waitFor();
          await assigned.getByRole('button',{name:'Change room for '+room}).click();
          await dialog.locator('[aria-haspopup="listbox"]').click();
          await page.getByRole('option').first().click();
          await dialog.getByLabel('Reason for change').fill('Near reception');
          await button(dialog,'Change room').click();
          await page.locator('[data-slot="modal-dialog"]').waitFor({state:'hidden'});
          const updated = state.store.getState().reservations.find(r=>r.reference===saved[0].reference);
          assert.notEqual(updated.units[0].assignment.unitId,saved[0].units[0].assignment.unitId);
          const newRoom = updated.units[0].assignment.name;
          await assigned.getByText(newRoom,{exact:true}).waitFor();
          await page.getByRole('searchbox',{name:'Search reservations'}).fill(newRoom.toLowerCase());
          await page.getByRole('row',{name}).getByText(newRoom,{exact:true}).last().waitFor();
          await button(page,'Find a reservation').click();
          const finder = page.getByRole('dialog',{name:'Find a reservation'});
          await finder.getByRole('searchbox').fill(newRoom.toLowerCase());
          await finder.getByRole('link',{name}).getByText(newRoom,{exact:true}).waitFor();
          await page.keyboard.press('Escape');
        }
        await go('/guests');
        await page.getByPlaceholder('Name, email or phone').fill(name);
        await page.getByText(name,{exact:true}).first().waitFor();
      });
    }
    await t.test('Mobile email preview, pause reminder and submit a test to the mock',async () => {
      await page.setViewportSize(phone);
      await go('/settings');
      await page.getByRole('tab',{name:'Email'}).click();
      await page.getByText('Booking confirmation',{exact:true}).first().click();
      await page.getByRole('option',{name:'Payment reminder'}).click();
      await page.getByText('Schedule enabled',{exact:true}).click();
      await page.getByText('Schedule paused',{exact:true}).first().waitFor();
      assert.deepEqual(state.paused,['reminder']);
      const preview = button(page,'Preview email');
      await preview.scrollIntoViewIfNeeded();
      await preview.click({timeout:2000});
      const dialog = page.getByRole('alertdialog',{name:/Payment reminder/});
      await dialog.frameLocator('iframe').getByText('Payment reminder',{exact:true}).waitFor();
      assert.match(await dialog.innerText(),/inbox@example.test/);
      await button(dialog,'Send test email').click();
      await dialog.waitFor({state:'hidden'});
      assert.deepEqual(state.sends,['reminder']);
    });
    await t.test('Reservations staff lose admin pages and manage bookings',async () => {
      state.role = 'reservations_staff';
      await page.setViewportSize(desktop);
      await go('/reservations');
      await button(page,'New reservation').waitFor();
      await page.waitForLoadState('networkidle');
      await page.goto(base+'/team');
      await page.waitForURL(base+'/');
      await page.waitForLoadState('networkidle');
      await page.goto(base+'/settings');
      assert.equal(await page.getByText('Email templates',{exact:true}).count(),0);
    });
    await t.test('Calendar-only view hides guest and edit controls',async () => {
      state.role = 'calendar';
      await go('/calendar');
      assert.equal(await button(page,'New reservation').count(),0);
      await button(page,'Day').click();
      await page.getByRole('table',{ name: 'Hourly availability by accommodation' }).waitFor();
      assert.equal(await page.locator('[data-booking-reference]').count(),0);
      assert.doesNotMatch(await page.locator('body').innerText(),/Alex Cruz|Test Guest|@example.test/);
      await page.waitForLoadState('networkidle');
      await page.goto(base+'/guests');
      await page.waitForURL(base+'/reservations?view=calendar');
    });
    await t.test('No uncaught page errors',()=>assert.deepEqual(errors,[]));
  });
}
