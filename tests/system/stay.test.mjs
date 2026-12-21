import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFixture, signIn, staffIdentity, base } from '../operations/ui-fixture.mjs';
import { button, createBooking } from '../operations/booking-steps.mjs';
import { systemFixture } from './fixture.mjs';

test('Operations → Edge → PostgreSQL persists one paid stay across two staff sessions', {timeout:60000}, async t=>{
  const system = await systemFixture(t,staffIdentity);
  const {close} = await startFixture(system);
  t.after(close);
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const errors=[];
  async function session() {
    const page = await browser.newPage({ignoreHTTPSErrors:true,reducedMotion:'reduce',viewport:{width:1440,height:900}});
    page.setDefaultTimeout(7000);
    await page.route('**/*',route=>new URL(route.request().url()).origin===base ? route.continue() : route.abort());
    page.on('pageerror',error=>errors.push(error.message));
    await signIn(page);
    return page;
  }
  const first=await session();
  const name=await createBooking(first,'postgres');
  const booking=async()=>{
    const rows=(await system.snapshot()).reservations.filter(r=>r.guest.name===name);
    assert.equal(rows.length,1);
    return rows[0];
  };
  const pending=await booking();
  assert.equal(pending.status,'pending');
  assert.equal(pending.total,420000);
  await button(first,'Record deposit').click();
  const deposit=first.getByRole('dialog');
  await deposit.getByLabel('Payment reference').fill('SYSTEM-DEPOSIT');
  await button(deposit,'Record deposit').click();
  await button(first,'Check in').waitFor();
  assert.equal((await booking()).status,'confirmed');
  const list=await first.context().newPage();
  await list.goto(base+'/continuity?manifest=1');
  await list.getByText(name,{exact:true}).first().waitFor({timeout:5000});
  assert.doesNotMatch(await list.locator('main').innerText(),/@|SYSTEM-DEPOSIT/);
  await list.emulateMedia({media:'print'});
  assert.ok((await list.pdf({preferCSSPageSize:true})).length>5000);
  await list.close();
  await first.close();

  const second=await session();
  await second.goto(base+'/reservations');
  await second.getByRole('searchbox',{name:'Search reservations'}).fill(name);
  await second.getByRole('row',{name}).click();
  await button(second,'Check in').click();
  await button(second,'Confirm check-in').click();
  await button(second,'Check out').click();
  const dialog=second.getByRole('dialog');
  const settle='Record payment and check out';
  await dialog.getByText(settle).click();
  await dialog.getByLabel('Payment reference').fill('system-deposit');
  await button(dialog,settle).click();
  await dialog.getByText(/already been recorded/).waitFor();
  const rejected=await booking();
  assert.ok(rejected.checkedInAt && !rejected.checkedOutAt);
  assert.equal(rejected.deposits.length,1);
  await dialog.getByLabel('Payment reference').fill('SYSTEM-BALANCE');
  await button(dialog,settle).click();
  await dialog.waitFor({state:'hidden'});
  const final=await booking();
  assert.equal(final.reference,pending.reference);
  assert.ok(final.checkedOutAt);
  assert.deepEqual(final.deposits.map(p=>[p.paymentReference,p.amount]),[['SYSTEM-BALANCE',210000],['SYSTEM-DEPOSIT',210000]]);
  const messages=(await system.snapshot()).communications.filter(m=>m.reference===final.reference);
  assert.deepEqual(messages.map(m=>m.status),['simulated']);
  const {rows}=await system.pool.query(`select action, actor_id from operations_demo.changes
    where property_id=$1 and action <> 'seed' order by version`,[system.property]);
  assert.deepEqual(rows.map(r=>r.action),['create','payment','check-in','check-out']);
  assert.ok(rows.every(r=>r.actor_id===system.user));
  assert.deepEqual(errors,[]);
});
