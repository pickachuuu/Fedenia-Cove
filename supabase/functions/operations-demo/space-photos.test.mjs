import test from 'node:test';
import assert from 'node:assert/strict';
import { readPhoto, variants } from '../_shared/demo/photos.ts';
import { demoRequest } from '../_shared/demo/commands.ts';
import { allowed, applyChange } from './actions.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { describeChange } from './activity.ts';
import sharp from 'sharp';

test('photo uploads require three size-limited WebP frames without metadata', async () => {
  const form = new FormData();
  const encode = async (width, metadata = false) => {
    const image = sharp({create:{width,height:50,channels:3,background:'blue'}});
    if (metadata) image.withMetadata();
    return new File([await image.webp().toBuffer()], 'image.webp', {type:'image/webp'});
  };
  for (const size of variants) form.set(size,await encode(100));
  assert.ok(await readPhoto(form));
  for (const invalid of [await encode(401), await encode(100,true),
    new File(['fake'],'a.webp',{type:'image/webp'}),new File([new Uint8Array(2100000)],'b.webp',{type:'image/webp'})]) {
    form.set('thumbnail',invalid);
    assert.equal(await readPhoto(form),undefined);
  }
  form.delete('thumbnail');
  assert.equal(await readPhoto(form),undefined);
});

test('only admins with Spaces access may change a gallery and legacy edits retain it', () => {
  const store = createWorkspace('2027-05-01','QA',false);
  const photoIds = [crypto.randomUUID(),crypto.randomUUID()];
  const change = {kind:'room',category:'room',name:'Suite',capacity:2,occupancy:2,nightlyPrice:450000,photoIds};
  assert.ok(allowed(change,'resort_admin',['accommodations.view']));
  assert.ok(!allowed(change,'resort_admin',[]));
  assert.ok(!allowed(change,'reservations_staff',['accommodations.view']));
  for (const ids of [[...photoIds,...photoIds],['../other'],Array.from({length:11},()=>crypto.randomUUID())]) {
    assert.ok(!demoRequest.safeParse({version:1,change:{...change,photoIds:ids}}).success);
  }
  const before = store.getState();
  assert.equal(applyChange(store,change).error,undefined);
  const after = store.getState();
  assert.ok(describeChange(change,before,after)[0].details.some(text => text.includes('Photos')));
  assert.deepEqual(after.rooms[0].photoIds,photoIds);
  const edit = {...change,id:after.rooms[0].id,photoIds:undefined,rates:after.rooms[0].rates};
  assert.equal(applyChange(store,edit).error,undefined);
  assert.deepEqual(store.getState().rooms[0].photoIds,photoIds);
});
