import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';
import { addDays, availableUnits, remainingBalance } from '../../supabase/functions/_shared/demo/preview-data.ts';

import { button, createBooking } from './booking-steps.mjs';

async function createAndFind(page,state,slug) {
  const name = await createBooking(page,slug);
  const current = () => state.store.getState().reservations.find(b=>b.guest.name===name);
  assert.equal(current().status,'pending');
  assert.equal(current().deposit,210000);
  assert.equal(current().total,420000);
  return current;
}

test('Chromium stay lifecycle', async t => {
  const {state,close} = await startFixture();
  t.after(close);
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({ignoreHTTPSErrors:true,reducedMotion:'reduce',viewport:{width:1440,height:900}});
  page.setDefaultTimeout(4500);
  await page.route('**/*',route=>new URL(route.request().url()).origin===base ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await signIn(page);

  await t.test('Pending cancellation returns inventory and creates a single simulated notice',async ()=>{
    const current = await createAndFind(page,state,'cancel');
    const room = state.store.getState().rooms.find(r=>r.id===current().units[0].type);
    const availability = () => availableUnits(room,current(),state.store.getState().reservations);
    const before = availability();
    await button(page,'More actions').click();
    await page.getByRole('menuitem',{name:'Cancel reservation'}).click();
    const cancel = page.getByRole('alertdialog',{name:'Cancel reservation'});
    await button(cancel,'Cancel reservation').click();
    await cancel.waitFor({state:'hidden'});
    assert.equal(current().status,'cancelled');
    assert.equal(availability(),before+1);
    const messages = state.store.getState().communications.filter(m=>m.reference===current().reference);
    assert.deepEqual(messages.map(m=>[m.kind,m.status]),[['cancellation','simulated']]);
  });

  await t.test('Invalid amount and duplicate receipt blocked, deposit confirms, checkout settles balance',async ()=>{
    const current = await createAndFind(page,state,'stay');
    const dialog = page.getByRole('dialog');
    await button(page,'Record deposit').click();
    const amount = dialog.getByLabel('Amount (₱)');
    assert.equal(await amount.inputValue(),'2100.00');
    await amount.fill('4200.01');
    await dialog.getByLabel('Payment reference').fill('QA-DEPOSIT');
    assert.ok(await button(dialog,'Record deposit').isDisabled());
    await dialog.getByText(/Enter a positive amount/).waitFor();
    assert.equal(current().deposits.length,0);
    await amount.fill('2100.00');
    assert.ok(await amount.evaluate(el => el === document.activeElement));
    await button(dialog,'Record deposit').click();
    await button(page,'Check in').waitFor();
    assert.equal(current().status,'confirmed');
    assert.equal(remainingBalance(current()),210000);
    await button(page,'Check in').click();
    await button(page,'Confirm check-in').click();
    await button(page,'Check out').click();
    assert.ok(current().checkedInAt);
    assert.ok(await button(dialog,'Confirm checkout').isDisabled());
    const settle = 'Record payment and check out';
    await dialog.getByText(settle).click();
    await dialog.getByLabel('Payment reference').fill('qa-deposit');
    await button(dialog,settle).click();
    await dialog.getByText(/already been recorded/).waitFor();
    assert.equal(current().deposits.length,1);
    assert.ok(!current().checkedOutAt);
    await dialog.getByLabel('Payment reference').fill('QA-BALANCE');
    await button(dialog,settle).click();
    await dialog.waitFor({state:'hidden'});
    assert.ok(current().checkedOutAt);
    assert.equal(remainingBalance(current()),0);
    await button(page,'Edit reservation').click();
    await dialog.getByText('Stay details are read-only for this reservation.').waitFor();
    assert.equal(await dialog.getByRole('button',{name:'Edit Stay details'}).count(),0);
    await dialog.getByRole('tab',{name:/Stay/}).click();
    assert.equal(await dialog.getByRole('spinbutton').count(),0);
    await dialog.getByRole('tab',{name:/Guest/}).click();
    assert.ok(await dialog.getByLabel('Lead guest').isEditable());
    assert.deepEqual(current().deposits.map(p=>p.paymentReference),['QA-BALANCE','QA-DEPOSIT']);
    const messages = state.store.getState().communications.filter(m=>m.reference===current().reference);
    assert.deepEqual(messages.map(m=>[m.kind,m.status]),[['confirmation','simulated']]);
    assert.deepEqual(state.changes,['create','cancel','create','payment','check-in','check-out']);
  });
  await t.test('direct links keep the selected stay on its calendar week and identify website payments', async () => {
    const { reservations } = state.store.getState();
    const original = reservations.find(r => r.status === 'confirmed' && !r.checkedInAt && r.units.length === 1 && r.departure > r.arrival);
    const reference = 'WEB-CALENDAR';
    const payment = { id: crypto.randomUUID(), amount: 50000, until: new Date().toISOString() };
    const at = new Date().toISOString();
    const booking = {
      ...original, reference, source: 'website', arrival: addDays(state.day, 28), departure: addDays(state.day, 30),
      requests: [{ id: crypto.randomUUID(), type: 'modify', at, status: 'approved', payment }],
      activity: [{ at, message: 'Offline payment recorded', actor: 'Front desk' }],
      deposits: [
        { at, amount: payment.amount, paymentReference: 'SIM-CHANGE-' + payment.id },
        { at, amount: 10000, paymentReference: 'DESK-PAYMENT' },
        { at, amount: 100000, paymentReference: 'SIM-' + reference },
      ],
    };
    state.store.setState({ reservations: [booking] });
    await page.goto(base + '/reservations?reference=' + reference);
    await button(page, 'View history').click();
    const history = page.getByRole('list', { name: 'Reservation activity' });
    await history.getByText('Simulated website payment', { exact: true }).waitFor();
    await history.getByText('Simulated booking change payment', { exact: true }).waitFor();
    await history.getByText('Offline payment recorded', { exact: true }).waitFor();
    assert.equal(await history.getByText('Offline deposit recorded').count(), 0);
    await button(page, 'Done').click();
    await button(page, 'Show stay on calendar').click();
    await page.locator('[data-booking-reference="WEB-CALENDAR"]').first().waitFor();
    await page.getByRole('tab', { name: 'Register' }).click();
    await button(page, 'Show stay on calendar').click();
    await page.locator('[data-booking-reference="WEB-CALENDAR"]').first().waitFor();
  });
  assert.deepEqual(errors,[]);
});
