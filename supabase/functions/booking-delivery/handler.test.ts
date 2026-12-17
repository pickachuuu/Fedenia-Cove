import { Webhook } from 'svix';
import assert from 'node:assert/strict';
import { receive, type DeliveryEvent } from './handler.ts';

const secret = 'whsec_' + btoa(crypto.randomUUID());
const id = crypto.randomUUID();
const provider = crypto.randomUUID();
const at = new Date().toISOString();
function signed(type: string, tagged = true, tamper = false, date = new Date()) {
  const body = JSON.stringify({ type, created_at: at, data: {
    email_id: provider, tags: tagged ? { booking_attempt: id } : {}, subject: 'Private message',
  } });
  return new Request('https://example.test', { method: 'POST', body: body + (tamper ? ' ' : ''),
    headers: { 'svix-id': 'msg_test', 'svix-timestamp': String(Math.floor(date.getTime() / 1000)),
      'svix-signature': new Webhook(secret).sign('msg_test', date, body) } });
}

Deno.test('verify signature and freshness before processing only tagged delivery events', async () => {
  const saved: DeliveryEvent[] = [];
  const save = async (event: DeliveryEvent) => { saved.push(event); return true; };
  const type = 'email.delivered';
  assert.equal((await receive(signed(type), undefined, save)).status, 503);
  assert.equal((await receive(signed(type, true, true), secret, save)).status, 401);
  assert.equal((await receive(signed(type, true, false, new Date(0)), secret, save)).status, 401);
  assert.equal((await receive(signed(type, false), secret, save)).status, 204);
  assert.equal((await receive(signed('email.opened'), secret, save)).status, 204);
  assert.equal(saved.length, 0);
  for (const name of ['delivered', 'delivery_delayed', 'failed', 'bounced', 'suppressed']) {
    assert.equal((await receive(signed('email.' + name), secret, save)).status, 204);
    assert.deepEqual(saved.at(-1), { p_id: id, p_provider_id: provider, p_at: at,
      p_delivery: name === 'delivery_delayed' ? 'delayed' : name });
  }
  assert.equal((await receive(signed(type), secret, async () => false)).status, 503);
});
