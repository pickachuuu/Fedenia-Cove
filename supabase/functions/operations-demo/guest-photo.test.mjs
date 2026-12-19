import test from 'node:test';
import assert from 'node:assert/strict';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { guestPhotoUrls } from '../_shared/demo/photo-cache.ts';
import { servePhoto } from '../guest-photo/serve.ts';

const id = crypto.randomUUID();
const urls = guestPhotoUrls('https://example.test', id);
const room = guestCatalog.keys().next().value;

test('guest photo cache revalidates publication before reusing a variant', async () => {
  let downloads = 0;
  const store = {
    roomFor: async key => key === id ? room : null,
    download: async () => { downloads++; return new Blob(['photo']); },
  };
  const first = await servePhoto(new Request(urls.card), store);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/webp');
  assert.equal(first.headers.get('cache-control'), 'public, max-age=1800, must-revalidate');
  const tag = first.headers.get('etag');
  assert.ok(tag);
  const recheck = url => new Request(url, { headers: { 'If-None-Match': tag } });
  const cached = await servePhoto(recheck(urls.card), store);
  assert.equal(cached.status, 304);
  assert.equal(cached.body, null);
  assert.equal(downloads, 1);
  assert.equal((await servePhoto(recheck(urls.thumbnail), store)).status, 200);
  const replacement = guestPhotoUrls('https://example.test', crypto.randomUUID());
  assert.notEqual(replacement.card, urls.card);
  store.roomFor = async () => room;
  assert.equal((await servePhoto(recheck(replacement.card), store)).status, 200);
  for (const removed of [null, 'unlisted']) {
    store.roomFor = async () => removed;
    const denied = await servePhoto(recheck(urls.card), store);
    assert.equal(denied.status, 404);
    assert.equal(denied.headers.get('cache-control'), 'no-store');
  }
  assert.equal(downloads, 3);
});

test('invalid photo requests never reach storage and failures are not cached', async () => {
  const store = {
    roomFor: async () => room,
    download: async () => { throw Error('offline'); },
  };
  for (const url of [urls.card + '&property=other', urls.card + '&size=gallery',
    urls.card.replace(id, 'invalid'), urls.card.replace('card','original')]) {
    assert.equal((await servePhoto(new Request(url), store)).status, 400);
  }
  const failed = await servePhoto(new Request(urls.card), store);
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('cache-control'), 'no-store');
});
