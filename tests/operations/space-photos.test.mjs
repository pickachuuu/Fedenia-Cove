import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium, webkit } from 'playwright';
import { startFixture, signIn, base } from './ui-fixture.mjs';
import { photoDimensions, variants, photoSizes } from '../../supabase/functions/_shared/demo/photos.ts';

for (const [engine, width] of [[chromium, 1440], [webkit, 375]]) {
  test(engine.name() + ' Spaces photo uploads and cover changes', async t => {
    const { state, close } = await startFixture();
    t.after(close);
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width,height:840}, ignoreHTTPSErrors:true, reducedMotion:'reduce'});
    page.setDefaultTimeout(9000);
    const button = name => page.getByRole('button',{name,exact:true}).first();
    const picker = page.locator('input[type=file]');
    const edit = async () => {
      await button('Edit Guest Room').click();
      await page.getByRole('tab',{name:'Details'}).click();
    };
    const save = async () => {
      await page.getByRole('tab',{name:'Review'}).click();
      await button('Save changes').click();
      await page.getByRole('dialog').waitFor({state:'hidden'});
    };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await signIn(page);
    await page.goto(base + '/accommodations');
    await edit();
    await picker.setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('invalid')});
    await button('Retry').waitFor();
    await page.getByText('Dismiss',{exact:true}).click();
    const source = 'apps/website/src/assets/';
    await picker.setInputFiles([source + 'stay-interior.webp',process.env.HEIC_FIXTURE || source + 'guest-room-daylight.webp']);
    await page.getByRole('button',{name:'Replace'}).nth(1).waitFor();
    assert.equal(state.photos.size,2);
    for (const files of state.photos.values()) for (const size of variants) {
      const bytes = new Uint8Array(await files[size].arrayBuffer());
      assert.ok(Math.max(...photoDimensions(bytes)) <= photoSizes[size]);
      assert.equal(files[size].type,'image/webp');
    }
    await page.getByText('Publish on website',{exact:true}).click();
    await page.getByLabel('Short description').fill('Quiet room overlooking the garden.');
    await page.getByLabel('Features and amenities').fill('Wi-Fi\nGarden patio');
    await page.getByLabel('Full description').fill('A separate lounge opens onto the terrace.');
    await page.getByLabel('Photo 1 caption').fill('Garden at sunrise');
    await button('Set cover').click();
    await save();
    assert.deepEqual(state.store.getState().rooms[0].photoIds, [...state.photos.keys()].reverse());
    const cover = state.store.getState().rooms[0].photoIds[0];
    const url = base + '/api/space-photos?id=' + cover + '&size=thumbnail';
    const first = await page.request.get(url);
    assert.equal(first.status(),200);
    assert.match(first.headers()['cache-control'],/private, no-cache/);
    assert.equal(first.headers()['content-type'],'image/webp');
    const headers = {'If-None-Match':first.headers().etag};
    const cached = await page.request.get(url,{headers});
    assert.equal(cached.status(),304);
    assert.equal((await cached.body()).length,0);
    state.role = 'calendar';
    assert.equal((await page.request.get(url,{headers})).status(),403);
    state.role = 'resort_admin';
    await page.reload();
    await button('View Guest Room photos').click();
    await page.getByRole('dialog').locator('img').evaluate(img => img.decode());
    await page.getByRole('dialog').getByRole('button',{name:'Next',exact:true}).click();
    await page.getByAltText('Space photo 2').evaluate(img => img.decode());
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await edit();
    assert.equal(await page.getByLabel('Photo 2 caption').inputValue(), 'Garden at sunrise');
    assert.equal(await page.getByLabel('Features and amenities').inputValue(), 'Wi-Fi\nGarden patio');
    assert.equal(state.store.getState().rooms[0].website.published,true);
    await button('Move photo 1 down').click();
    await button('Remove').click();
    await save();
    assert.deepEqual(state.store.getState().rooms[0].photoIds, [...state.photos.keys()].slice(1));
    const rotated = await sharp({create:{width:3200,height:2400,channels:3,background:'blue'}})
      .withMetadata({orientation:6}).jpeg().toBuffer();
    await edit();
    await page.route('**/api/space-photos*', route => route.request().method() === 'POST' ? route.abort() : route.continue(), { times:1 });
    const chooser = page.waitForEvent('filechooser');
    await button('Replace').click();
    await (await chooser).setFiles({name:'portrait.jpg',mimeType:'image/jpeg',buffer:rotated});
    await button('Retry').click();
    await button('Replace').waitFor();
    const replacement = [...state.photos.values()].at(-1);
    assert.deepEqual(photoDimensions(new Uint8Array(await replacement.gallery.arrayBuffer())),[1440,1920]);
    await save();
    assert.deepEqual(state.store.getState().rooms[0].photoIds,[...state.photos.keys()].slice(-1));
    const retired = await page.request.get(url,{headers});
    assert.equal(retired.status(),404);
    assert.match(retired.headers()['cache-control'],/no-store/);
    const names = ['Amihan Beach Cottage', 'Habagat Pool Villa', 'Coral Family Loft', 'Pearl Garden Room', 'Sunset Cove Villa'];
    state.store.setState(({ rooms }) => ({
      rooms: rooms.map((room, i) => i < names.length
        ? { ...room, name: names[i], photoIds: rooms[0].photoIds } : room),
    }));
    await page.reload();
    const last = button('Edit Sunset Cove Villa');
    await last.waitFor();
    const footer = await page.getByLabel('Item pages').boundingBox();
    const row = await last.locator('xpath=ancestor::*[self::tr or self::li][1]').boundingBox();
    assert.ok(row.y + row.height <= footer.y, 'Last space must clear pagination');
    if (width >= 768) {
      const item = page.locator('tbody tr').filter({ has: last }).locator('td').first();
      const photo = await item.locator('img').boundingBox();
      const category = await item.locator('small').first().boundingBox();
      assert.ok(category.x >= photo.x + photo.width, 'Category belongs beside the cover');
      const above = photo.y - row.y;
      const below = row.y + row.height - photo.y - photo.height;
      assert.ok(Math.min(above, below) >= 10, 'Leave space around the cover');
      assert.ok(Math.abs(above - below) <= 2, 'Center the cover vertically');
    }
    assert.deepEqual(errors,[]);
  });
}
