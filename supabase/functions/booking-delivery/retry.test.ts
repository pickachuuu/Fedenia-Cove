import { Webhook } from 'svix';
import assert from 'node:assert/strict';
import { receive, type DeliveryEvent } from './handler.ts';

const secret = 'whsec_' + btoa(crypto.randomUUID());
const attempt = crypto.randomUUID();
const provider = crypto.randomUUID();
function signed(id: string, at = new Date()) {
  const body = JSON.stringify({ type: 'email.bounced', created_at: at.toISOString(),
    data: { email_id: provider, tags: { booking_attempt: id }, bounce: { message: 'Private reason' } } });
  return new Request('https://example.test', { method: 'POST', body,
    headers: { 'svix-id': 'msg_retry', 'svix-timestamp': String(Math.floor(at.getTime()/1000)),
      'svix-signature': new Webhook(secret).sign('msg_retry', at, body) } });
}

Deno.test('invalid signatures and irrelevant signed events cannot trigger storage', async () => {
  let calls = 0;
  const record = async () => { calls++; return true; };
  assert.equal((await receive(new Request('https://example.test'), secret, record)).status, 405);
  assert.equal((await receive(signed(attempt), 'whsec_' + btoa('wrong'), record)).status, 401);
  assert.equal((await receive(signed('not-an-id'), secret, record)).status, 204);
  assert.equal((await receive(signed(attempt, new Date(Date.now()+3600000)), secret, record)).status, 401);
  assert.equal(calls, 0);
});

Deno.test('database outages request retry and a replay retains only the same delivery metadata', async () => {
  const event = signed(attempt);
  const calls: DeliveryEvent[] = [];
  async function write(record: DeliveryEvent) {
    calls.push(record);
    if (calls.length === 1) throw Error('Private error');
    return true;
  }
  const retry = await receive(event.clone(), secret, write);
  assert.equal(retry.status, 503);
  assert.equal(await retry.text(), '');
  assert.equal((await receive(event, secret, write)).status, 204);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(calls[1], { p_id: attempt, p_provider_id: provider, p_delivery: 'bounced', p_at: calls[1].p_at });
});
