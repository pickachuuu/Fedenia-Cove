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
    page.on('pageerror', error => errors.push(error.message));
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
    await t.test('Admin pages load without document overflow',async () => {
      const problems = [];
      for (const path of Object.keys(pages)) {
        await go(path);
        if (path === '/calendar') assert.equal(new URL(page.url()).searchParams.get('view'),'calendar');
        if (path === '/settings') await button(page,'Preview email').waitFor();
        for (const width of [320,375,768,1440]) {
          await page.setViewportSize({width,height:850});
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (overflow > 1) problems.push({path,width,overflow});
        }
      }
      assert.deepEqual(problems,[]);
    });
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
      await page.keyboard.press('Escape');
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
        assert.ok(s.notes.some(n=>n.reference===saved[0].reference && n.body==='Internal test note'));
        assert.ok(s.guests.some(g=>g.id===saved[0].guestId && g.name===name));
        await page.waitForURL(url=>url.pathname==='/reservations');
        await go('/guests');
        await page.getByPlaceholder('Name, email or phone').fill(name);
        await page.getByText(name,{exact:true}).first().waitFor();
      });
    }
    await t.test('Mobile email preview, pause reminder and submit a test to the mock',async () => {
      await page.setViewportSize(phone);
      await go('/settings');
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
      assert.doesNotMatch(await page.locator('body').innerText(),/Alex Cruz|Test Guest|@example.test/);
      await page.waitForLoadState('networkidle');
      await page.goto(base+'/guests');
      await page.waitForURL(base+'/reservations?view=calendar');
    });
    await t.test('No uncaught page errors',()=>assert.deepEqual(errors,[]));
  });
}
