import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';

const button = (root,name) => root.getByRole('button',{name,exact:true}).first();
test('Operations save interruption and concurrent editor scenarios', {timeout:90000}, async t=>{
  const {state,close}=await startFixture();
  t.after(close);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  // Two Guest Room units are free in the seed. Restore them between independent scenarios.
  t.beforeEach(() => state.store.setState(state.store.getInitialState(), true));
  const pageFor=async name=>{
    const page=await browser.newPage({ignoreHTTPSErrors:true, reducedMotion:'reduce'});
    page.setDefaultTimeout(6500);
    await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await signIn(page);
    await button(page,'New reservation').click();
    const dialog=page.getByRole('dialog');
    await button(dialog,'Continue').click();
    await button(dialog,'Add Guest Room').click();
    await button(dialog,'Continue').click();
    await dialog.getByLabel('Lead guest').fill(name);
    await dialog.getByLabel('Email (optional)').fill(name+'@example.test');
    await button(dialog,'Review').click();
    const submit=button(dialog,'Create reservation');
    await submit.waitFor();
    const saved=()=>state.store.getState().reservations.filter(r=>r.guest.name===name).length;
    return {page,dialog,submit,saved};
  };
  await t.test('offline editor keeps draft and blocks writes through resynchronization',async()=>{
    const {page,submit,dialog,saved}=await pageFor('Disconnected');
    await page.context().setOffline(true);
    await page.getByText('Read-only',{exact:true}).waitFor();
    await submit.click();
    await dialog.getByText(/Read-only until/).first().waitFor();
    assert.equal(saved(),0);
    await page.context().setOffline(false);
    await page.getByText('Read-only',{exact:true}).waitFor({state:'hidden'});
    await submit.click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(saved(),1);
    await page.close();
  });
  await t.test('second browser receives stale save feedback without losing the first save',async()=>{
    const [a,b]=await Promise.all([pageFor('First'),pageFor('Second')]);
    await a.submit.click();
    await a.dialog.waitFor({state:'hidden'});
    await b.submit.click();
    await b.dialog.getByText(/Demo data changed/).first().waitFor();
    assert.equal(a.saved(),1);
    assert.equal(b.saved(),0);
    await Promise.all([a.page.close(),b.page.close()]);
  });
  await t.test('revocation during an open editor prevents a write',async()=>{
    const {submit,dialog,saved,page}=await pageFor('Revoked');
    state.role='calendar';
    try {
      await submit.click();
      await dialog.getByText(/Action not permitted/).first().waitFor();
      assert.equal(saved(),0);
    } finally {state.role='resort_admin'; await page.close();}
  });
  await t.test('slow save and repeated clicks cannot duplicate the booking',async()=>{
    const {submit,dialog,saved,page}=await pageFor('Delayed');
    let calls=0;
    await page.route(base+'/**',async route=>{
      const req=route.request();
      if(req.method()==='POST' && req.postData()?.includes('Delayed')){
        calls++;
        const response=await route.fetch();
        await new Promise(resolve=>setTimeout(resolve,750));
        return route.fulfill({response});
      }
      return route.fallback();
    });
    await submit.dblclick();
    await dialog.waitFor({state:'hidden'});
    assert.equal(calls,1);
    assert.equal(saved(),1);
    await page.close();
  });
  await t.test('response lost after commit, reload shows a single booking',async()=>{
    const {submit,saved,page}=await pageFor('Interrupted');
    let dropped=false;
    await page.route(base+'/**',async route=>{
      const req=route.request();
      if(!dropped && req.method()==='POST' && req.postData()?.includes('Interrupted')){
        const response=await route.fetch();
        assert.equal(response.ok(),true);
        dropped=true;
        return route.abort('connectionreset');
      }
      return route.fallback();
    });
    await submit.click();
    await page.getByText(/Could not confirm the save/).first().waitFor();
    assert.equal(dropped,true);
    assert.equal(saved(),1);
    await page.goto(base+'/guests');
    await page.getByPlaceholder('Name, email or phone').fill('Interrupted');
    await page.getByText('Interrupted',{exact:true}).first().waitFor();
    assert.equal(saved(),1);
    await page.close();
  });
});
