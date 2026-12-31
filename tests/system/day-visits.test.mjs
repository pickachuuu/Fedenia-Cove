import { chooseDates, reviewRoom } from './booking-picker.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { visitPreview } from './day-visits.mjs';

test('day-only cottage, dual-use rooms and overnight bookings share one calendar', {timeout:60000}, async t => {
  const { site, origin, snapshot, local } = await visitPreview(t);
  for (let n=0; n<100; n++) {
    if (await fetch(site+'/book/').then(r=>r.ok).catch(()=>false)) break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({ viewport:{width:1200,height:860}, reducedMotion:'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*', route=>[site,origin,'http://'+local].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const press = name=>page.getByRole('button',{name}).first().click();
  const availability = origin+'/functions/v1/guest-availability?*';
  await page.route(availability, async route=>{
    const query = new URL(route.request().url()).searchParams;
    // The range must still be checked if only arrival calendars are supported.
    if (query.has('month') && query.has('arrival')) return route.fulfill({ status: 400, json: {} });
    const response = await route.fetch();
    const data = await response.json();
    if (data.options) data.options = data.options.map(room=>({...room, available:0}));
    await route.fulfill({response,json:data});
  });
  await page.goto(site+'/book/');
  await page.waitForURL('**/accommodation/');
  const pearl = page.locator('#pearl-garden-room [data-book]');
  await pearl.click();
  const picker = page.locator('.booking-picker');
  await picker.waitFor();
  assert.equal(await page.locator('.stay-search').count(), 0);
  const dialog = await picker.elementHandle();
  await press('Remove one guest');
  assert.ok(await picker.getByText('Continue').isDisabled());
  for (const day of [false, true]) {
    if (day) {
      await page.setViewportSize({width:390,height:844});
      await press('Day use');
    }
    await chooseDates(page, {day});
    await picker.getByText(/sold out/).waitFor();
    assert.ok(await picker.getByText('Continue').isDisabled());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await press('Overnight');
  assert.ok(await dialog.evaluate(el => el === document.querySelector('.booking-picker')));
  await picker.getByRole('group', { name: 'guest quantity' }).getByText('1', { exact: true }).waitFor();
  await picker.getByText(/sold out/).waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({state:'hidden'});
  await page.locator('#pearl-garden-room [data-book]:focus').waitFor();
  assert.equal(await page.locator('.trip-toggle').count(), 0);
  await page.unroute(availability);
  await pearl.click();
  await reviewRoom(page, {nights:2});
  const stay = page.getByRole('dialog',{name:'Your stay'});
  await stay.getByText('₱8,400',{exact:true}).first().waitFor();
  await press('Add another accommodation');
  await page.locator('#coral-family-loft [data-book]').click();
  await picker.locator('.shared-dates').waitFor();
  assert.equal(await picker.locator('.picker-modes').count(),0);
  await picker.getByText('Continue').click();
  await stay.getByText('₱22,000',{exact:true}).first().waitFor();
  await press('Remove one Coral');
  await stay.getByText('₱8,400',{exact:true}).first().waitFor();
  await press('Remove one Pearl');
  await pearl.click();
  await press('Day use');
  await reviewRoom(page,{day:true});
  const visitTicket = page.getByRole('dialog',{name:'Your visit'});
  await visitTicket.getByText('₱3,000',{exact:true}).first().waitFor();
  await press('Remove one Pearl');
  await page.setViewportSize({width:1200,height:860});
  await page.goto(site+'/accommodation/');
  const stayType = page.getByRole('combobox',{name:'Stay type'});
  await stayType.getByText('All',{exact:true}).waitFor();
  const search = await page.getByRole('searchbox').boundingBox();
  const stayField = await stayType.boundingBox();
  assert.ok(stayField.y < search.y + search.height && search.y < stayField.y + stayField.height);
  const results = page.locator('article[data-space]:visible');
  assert.equal(await results.count(),6);
  const stayLabels = name => page.getByRole('article',{name}).locator('.stay-types span:visible').allTextContents();
  assert.deepEqual(await stayLabels('Amihan Beach Cottage'),['Day use']);
  assert.deepEqual(await stayLabels('Pearl Garden Room'),['Overnight','Day use']);
  assert.deepEqual(await stayLabels('Coral Family Loft'),['Overnight']);
  await t.test('mobile wordmark stays visually still at fractional device scales', async () => {
    for (const deviceScaleFactor of [1.482,1.366]) {
      const phone = await browser.newPage({
        viewport:{width:440,height:956}, deviceScaleFactor, isMobile:true, hasTouch:true,
      });
      try {
        await phone.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort());
        await phone.goto(site+'/accommodation/');
        const wordmark = phone.locator('.site-wordmark');
        await wordmark.waitFor();
        await phone.evaluate(() => document.fonts.ready);
        // A stable CSS bounding box can still hide a one-pixel shift in the painted glyphs.
        const clip = await wordmark.boundingBox();
        const initial = await phone.screenshot({clip});
        for (const y of [1,7,66,556,1137,1911,2222,3410]) {
          await phone.evaluate(top => window.scrollTo(0,top),y);
          const frame = await phone.screenshot({clip});
          assert.ok(frame.equals(initial),`Wordmark moved at scroll ${y}, scale ${deviceScaleFactor}`);
        }
      } finally {
        await phone.close();
      }
    }
  });
  await t.test('mobile navigation keeps the catalog in place and releases it on close', async () => {
    await page.setViewportSize({width:390,height:844});
    const card = page.getByRole('article',{name:'Sunset Cove Villa'});
    await card.evaluate(el => el.scrollIntoView({block:'start'}));
    const position = await page.evaluate(() => scrollY);
    assert.ok(position > 0);
    assert.ok(await card.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    const menu = page.locator('.menu-toggle');
    await menu.click();
    const locked = () => page.evaluate(() => ['hidden','clip'].includes(getComputedStyle(document.documentElement).overflowY));
    assert.ok(await locked());
    await page.mouse.move(190,700);
    await page.mouse.wheel(0,180);
    await page.locator('.site-nav summary').click();
    assert.equal(await page.evaluate(() => scrollY),position);
    await menu.click();
    assert.equal(await locked(),false);
    assert.equal(await page.evaluate(() => scrollY),position);
    await page.setViewportSize({width:1200,height:860});
  });
  await stayType.click();
  await page.getByRole('option',{name:'Overnight',exact:true}).click();
  assert.equal(await results.count(),5);
  await stayType.click();
  await page.getByRole('option',{name:'All',exact:true}).click();
  await stayType.getByText('All',{exact:true}).waitFor();
  assert.equal(await results.count(),6);
  await stayType.click();
  await page.getByRole('option',{name:'Day use'}).click();
  assert.equal(await results.count(),3);
  await page.getByRole('link',{name:'Explore Pearl Garden Room'}).first().click();
  await page.getByText('Visit hours').waitFor();
  await page.locator('a.check').click();
  await picker.locator('.visit-trigger').waitFor();
  await press('Overnight');
  await picker.locator('.date-range-picker__trigger').waitFor();
  await page.goto(site+'/accommodation/');
  await page.getByRole('link',{name:'Explore Amihan Beach Cottage'}).first().click();
  await page.getByText('Visit hours').waitFor();
  assert.equal(await page.locator('#minimum').isVisible(),false);
  await page.goto(site+'/book/amihan-beach-cottage/');
  await picker.waitFor();
  assert.equal(await picker.locator('.picker-modes').count(), 0);
  await page.setViewportSize({width:390,height:844});
  await chooseDates(page,{day:true});
  await picker.getByText(/8:00 AM – 5:00 PM/).waitFor();
  await picker.getByText('Continue').click();
  const ticket = page.getByRole('dialog',{name:'Your visit'});
  await ticket.getByText('₱2,500',{exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.getByRole('button',{name:/Continue to checkout/}).first().click();
  await page.getByLabel('Full name').fill('Sample Visitor');
  await page.getByLabel('Email address').fill('visitor@example.test');
  await page.getByLabel('Phone number').fill('09171234567');
  assert.equal(await page.getByLabel('Expected arrival').inputValue(),'');
  await page.getByLabel('Expected arrival').selectOption('600');
  await press('Review booking');
  await page.getByText('Expected arrival · 10:00 AM').waitFor();
  await page.getByRole('checkbox').check();
  await press('Continue to payment');
  await press('Simulate payment');
  await page.getByText('Demo booking confirmed').first().waitFor();
  const [visit] = (await snapshot()).reservations;
  assert.equal(visit.arrival,visit.departure);
  assert.deepEqual(visit.schedule,{kind:'day',start:480,end:1020});
  assert.equal(visit.expectedArrivalMinutes,600);
  assert.equal(visit.total,250000);
  const query = new URLSearchParams({month:visit.arrival.slice(0,7),room:'amihan-beach-cottage',mode:'day'});
  const calendar = await (await fetch(origin+'/functions/v1/guest-availability?'+query)).json();
  assert.ok(calendar.unavailable.includes(visit.arrival));
  await page.goto(site+'/manage-booking/');
  await page.getByLabel('Booking reference').fill(visit.reference);
  await page.getByLabel('Booking email').fill(visit.guest.email);
  await press('Email my private link');
  await page.getByText(/single-use link/).waitFor();
  const messages = await (await fetch(origin+'/test-mail')).json();
  const link = messages.at(-1).text.split('\n').find(line=>line.startsWith(site+'/manage-booking/#'));
  await page.goto(link);
  await page.getByRole('heading',{name:'Your visit'}).waitFor();
  await page.getByLabel('Expected arrival').selectOption('690');
  await press('Save expected arrival');
  await page.getByText(/Expected arrival saved/).waitFor();
  const [updated] = (await snapshot()).reservations;
  assert.equal(updated.expectedArrivalMinutes,690);
  assert.deepEqual(updated.schedule,visit.schedule);
  assert.deepEqual(updated.units,visit.units);
  assert.equal(updated.total,visit.total);
  assert.deepEqual(updated.deposits,visit.deposits);
  await page.getByLabel('Expected arrival').selectOption('');
  await press('Save expected arrival');
  await page.getByText(/Expected arrival saved/).waitFor();
  assert.equal((await snapshot()).reservations[0].expectedArrivalMinutes,undefined);
  await press('Edit visit date and guests');
  await page.getByRole('button',{name:/Choose visit date/}).waitFor();
  assert.equal(await page.getByText(/Sleeps/).count(),0);
  assert.deepEqual(errors,[]);
});

test('one checkout reserves overnight rooms and day spaces for different groups', {timeout:60000}, async t => {
  const {site,origin,snapshot,local} = await visitPreview(t);
  for (let n=0; n<100; n++) {
    if (await fetch(site+'/book/').then(r=>r.ok).catch(()=>false)) break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:1200,height:860},reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);
  await page.route('**/*', route=>[site,origin,'http://'+local].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const press = name=>page.getByRole('button',{name}).first().click();
  const ticket = page.locator('.trip-panel');
  async function openTicket() {
    await press(/View trip/);
    await ticket.waitFor();
  }
  async function closeTicket() {
    await page.keyboard.press('Escape');
    await ticket.waitFor({state:'hidden'});
    await page.locator('.trip-toggle:focus').waitFor();
  }
  await page.goto(site+'/book/');
  await page.locator('#pearl-garden-room [data-book]').click();
  await reviewRoom(page);
  await press('Add another accommodation');
  await page.locator('#pearl-garden-room [data-book]').click();
  await press('Day use');
  await chooseDates(page,{day:true});
  await page.locator('.booking-picker .warning').waitFor();
  assert.ok(await page.locator('.booking-picker .checkout-primary').isDisabled());
  await press('Close booking');
  await page.locator('#amihan-beach-cottage [data-book]').click();
  await press('Remove one guest');
  await reviewRoom(page, {day:true, offset:2});
  await ticket.getByText('₱6,700',{exact:true}).waitFor();
  async function checkTicket(group) {
    await ticket.locator('.promo summary').click();
    const promo = ticket.getByLabel('Promotion code · ' + group);
    await promo.waitFor();
    assert.equal(await ticket.locator('.promo-code').count(), 1);
    assert.ok(await promo.evaluate(input => {
      const ticket = input.closest('#quote');
      const field = input.getBoundingClientRect();
      return [...ticket.querySelectorAll('.stay-item, .trip-group')].every(row => row.getBoundingClientRect().bottom <= field.top)
        && field.bottom <= ticket.querySelector('.folio-slip').getBoundingClientRect().top;
    }), 'Promotion code follows both groups and precedes the totals');
    const images = [];
    for (const name of ['Pearl Garden Room', 'Amihan Beach Cottage']) {
      const row = ticket.locator('.stay-item').filter({hasText:name});
      const photo = row.locator('img');
      await photo.scrollIntoViewIfNeeded();
      await photo.evaluate(image => image.decode());
      assert.ok(await photo.isVisible(), name + ' photo is visible');
      images.push(await photo.getAttribute('src'));
    }
    assert.notEqual(images[0], images[1]);
  }
  await checkTicket('Overnight stay');
  await press('Add one day guest');
  const dayGuests = ticket.getByRole('group',{name:'day guest quantity'});
  await dayGuests.getByText('2',{exact:true}).waitFor();
  await press('Remove one day guest');
  await dayGuests.getByText('1',{exact:true}).waitFor();
  const overnight = ticket.getByRole('region',{name:'Overnight stay'});
  const visitGroup = ticket.getByRole('region',{name:'Day visit'});
  const weekday = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /;
  const checkIn = await overnight.locator('.trip-dates strong').first().textContent();
  const checkOut = await overnight.locator('.trip-dates strong').last().textContent();
  assert.match(checkIn,weekday);
  assert.match(checkOut,weekday);
  const rangeTrigger = overnight.getByRole('button', { name: /Choose stay dates/ });
  assert.deepEqual(await rangeTrigger.locator('strong').allTextContents(), [checkIn, checkOut]);
  await rangeTrigger.click();
  const rangeCalendar = page.locator('[data-slot="range-calendar"]');
  await rangeCalendar.waitFor();
  await page.keyboard.press('Escape');
  await rangeCalendar.waitFor({ state: 'hidden' });
  assert.ok(await rangeTrigger.isVisible());
  assert.equal(await visitGroup.locator('.trip-dates strong').textContent(),checkOut);
  for (const [key, expected] of [['ArrowLeft',checkIn],['ArrowRight',checkOut]]) {
    await press(/Choose visit date/);
    await page.locator('[role=grid] [data-selected=true]').first().focus();
    await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    await visitGroup.getByText(expected,{exact:true}).waitFor();
    await ticket.getByText('₱6,700',{exact:true}).waitFor();
  }
  await overnight.getByText(checkIn,{exact:true}).waitFor();
  await closeTicket();
  await openTicket();
  await dayGuests.getByText('1',{exact:true}).waitFor();
  await closeTicket();
  await page.reload();
  await page.setViewportSize({width:390,height:844});
  await openTicket();
  await ticket.getByText('₱6,700',{exact:true}).waitFor();
  await visitGroup.getByText(checkOut,{exact:true}).waitFor();
  await checkTicket('Overnight stay');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await ticket.getByRole('button',{name:/Continue to checkout/}).click();
  await page.getByLabel('Full name').fill('Sample Family');
  await page.getByLabel('Email address').fill('family@example.test');
  await page.getByLabel('Phone number').fill('09171234567');
  await page.getByLabel('Expected arrival').selectOption('600');
  await press('Review booking');
  const summary = page.getByRole('complementary',{name:'Booking summary'});
  await summary.locator('.visit-dates').getByText(checkOut,{exact:true}).waitFor();
  await summary.getByText(checkIn,{exact:true}).waitFor();
  assert.equal((await page.locator('.checkout-terms').textContent()).match(/Refunds/g)?.length,1);
  await press('Edit trip');
  await visitGroup.getByText(checkOut,{exact:true}).waitFor();
  await ticket.getByRole('button',{name:/Continue to checkout/}).click();
  assert.equal(await page.getByLabel('Full name').inputValue(),'Sample Family');
  assert.equal(await page.getByLabel('Expected arrival').inputValue(),'600');
  await press('Review booking');
  await page.getByRole('checkbox').check();
  await press('Continue to payment');
  await page.getByRole('button',{name:/Simulate payment of ₱3,350/}).waitFor();
  await page.reload();
  await press('Simulate payment');
  await page.getByText('Demo booking confirmed').first().waitFor();
  const {reservations} = await snapshot();
  assert.equal(reservations.length,2);
  const day = reservations.find(r=>r.schedule.kind==='day');
  const night = reservations.find(r=>r.schedule.kind==='overnight');
  assert.equal(night.companionReference,day.reference);
  assert.equal(day.arrival,night.departure);
  assert.equal(day.expectedArrivalMinutes,600);
  assert.equal(night.expectedArrivalMinutes,undefined);
  assert.deepEqual([night.partySize,day.partySize],[2,1]);
  assert.deepEqual([night.deposits[0].amount,day.deposits[0].amount],[210000,125000]);
  const emails = await (await fetch(origin+'/test-mail')).json();
  assert.equal(emails.length,2);
  for (const r of reservations) {
    assert.equal(r.status,'confirmed');
    assert.ok(emails.some(m=>m.text.includes(r.reference)));
    await page.getByText(r.reference,{exact:true}).waitFor();
  }
});

test('a late checkout shows review instead of confirmation or another payment after reload', {timeout:60000}, async t => {
  const {site, pool, property, snapshot} = await visitPreview(t);
  for (let n=0; n<100; n++) {
    if (await fetch(site+'/book/').then(r=>r.ok).catch(()=>false)) break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const press = name => page.getByRole('button',{name}).first().click();
  await page.goto(site+'/book/amihan-beach-cottage/');
  await reviewRoom(page,{day:true});
  await press(/Continue to checkout/);
  await page.getByLabel('Full name').fill('Sample Visitor');
  await page.getByLabel('Email address').fill('visitor@example.test');
  await page.getByLabel('Phone number').fill('09171234567');
  await press('Review booking');
  await page.getByRole('checkbox').check();
  await press('Continue to payment');
  await page.getByRole('button',{name:/Simulate payment/}).waitFor();
  const [booking] = (await snapshot()).reservations;
  // A result arrives while the browser still displays the original countdown.
  await pool.query("update operations_demo.reservations set record=jsonb_set(record,'{holdUntil}',to_jsonb(now()-interval '1 second')) where property_id=$1 and reference=$2",[property,booking.reference]);
  await press(/Simulate payment/);
  for (const reload of [false,true]) {
    if (reload) await page.reload();
    await page.getByRole('heading',{name:'Payment under review'}).waitFor();
    await page.getByText(booking.reference,{exact:true}).waitFor();
    await page.getByText(/Please do not pay again/).waitFor();
    assert.equal(await page.getByRole('button',{name:/Simulate payment/}).count(),0);
    assert.equal(await page.getByText('Demo booking confirmed').count(),0);
  }
  const state = await snapshot();
  assert.equal(state.reservations[0].requests.length,1);
  assert.equal(state.communications.length,0);
});
