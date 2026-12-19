import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDeliveryResult, sendTestConfirmation } from '../_shared/demo/resend.ts';
import { bookingEmailHtml } from '../_shared/demo/booking-email.ts';

const testMailbox = 'tester@example.test';
const pending = {
  id: crypto.randomUUID(), status: 'pending', recipient: 'guest@example.test', testRecipient: testMailbox,
  subject: 'Booking <FC-001>', body: 'Maayong adlaw, <script>alert(1)</script>!\n\nConfirmed.\n\nVilla & room\nGuests: 3',
};
test('Resend only gets the controlled test address, escaped snapshot, and stable attempt key', async () => {
  const response = await sendTestConfirmation(pending, 'private', testMailbox, async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(init.headers['Idempotency-Key'], 'booking-confirmation/' + pending.id);
    const data = JSON.parse(init.body);
    assert.deepEqual(data.to, [testMailbox]);
    assert.deepEqual(data.tags, [{name: 'booking_attempt', value: pending.id}]);
    assert.doesNotMatch(init.body, /guest@example.test|private/);
    assert.match(data.text, /Guests: 3/);
    assert.equal(data.html, bookingEmailHtml(pending));
    const [banner] = data.attachments;
    assert.ok(data.html.includes('src="cid:' + banner.content_id + '"'));
    assert.match(data.html, /alt="Fedenia Cove"/);
    assert.doesNotMatch(data.html, /data:image/);
    assert.match(banner.content, /^\/9j\//);
    assert.ok(bookingEmailHtml(pending, 'preview').includes('data:image/jpeg;base64,' + banner.content));
    assert.doesNotMatch(data.html, /<script>|<FC-001>/);
    assert.match(data.html, /Villa &amp; room/);
    return Response.json({ id: 'email-id' });
  });
  assert.deepEqual(response, {status:'accepted',providerId:'email-id'});
});

test('no external call for simulations, unapproved targets, or missing credentials', async () => {
  let requests = 0;
  const call = () => { requests++; };
  for (const msg of [{...pending, status:'simulated'}, {...pending, testRecipient:pending.recipient}]) {
    assert.equal((await sendTestConfirmation(msg, 'secret', testMailbox, call)).status, 'failed');
  }
  await sendTestConfirmation(pending, undefined, testMailbox, call);
  for (const target of [undefined, '', 'a@example.com,b@example.com']) {
    await sendTestConfirmation({...pending, testRecipient:target}, 'secret', target, call);
  }
  assert.equal(requests, 0);
});

test('rejects are distinct from network uncertainty and do not expose provider errors', async () => {
  for (const [response, status] of [[403, 'failed'],[429,'failed'],[503,'unknown'],[200,'unknown'],[0,'unknown']]) {
    const outcome = await sendTestConfirmation(pending,'secret',testMailbox,async () => {
      if (!response) throw Error('secret');
      return Response.json({message:'secret'}, {status:response});
    });
    assert.equal(outcome.status, status);
    assert.equal(!!outcome.retryable,response===429);
    assert.doesNotMatch(JSON.stringify(outcome), /secret/);
  }
});

test('retry only a transient status write, stop after the second failure or a denied state change',async()=>{
  let attempts=0;
  assert.ok(await saveDeliveryResult(async()=>{
    if(++attempts===1) throw Error('lost response');
    return {error:null,data:true};
  }));
  assert.equal(attempts,2);
  attempts=0;
  assert.equal(await saveDeliveryResult(async()=>{attempts++; return {error:'offline',data:null};}),false);
  assert.equal(attempts,2);
  attempts=0;
  assert.equal(await saveDeliveryResult(async()=>{attempts++; return {error:null,data:false};}),false);
  assert.equal(attempts,1);
});
