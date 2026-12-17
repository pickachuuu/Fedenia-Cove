import assert from 'node:assert/strict';
import test from 'node:test';
import { dueEmails, sampleEmail, scheduledMessage, templateKinds } from '../_shared/demo/email-templates.ts';
import { bookingEmailHtml } from '../_shared/demo/booking-email.ts';
import { sampleReservations } from '../_shared/demo/preview-data.ts';

const day = '2027-05-06';
const sample = sampleReservations(day)[0];
const at = local => Date.parse(local + ':00+08:00');
const created = '2027-05-01T08:00:00+08:00';
const stay = { ...sample, guestId: 'profile', emailScheduleStartedAt: created };
const pending = { ...stay, status: 'pending', deposits: [], holdUntil: '2027-05-03T15:00:00+08:00' };

test('all gallery samples are fictional and render matching email headings and header images', () => {
  assert.equal(templateKinds.length, 13);
  for (const kind of templateKinds) {
    const id = crypto.randomUUID();
    const message = sampleEmail(kind, day, id);
    assert.equal(message.id, id);
    assert.equal(message.kind, kind);
    assert.equal(message.status, 'simulated');
    assert.match(message.recipient, /@example\.test$/);
    assert.match(message.body, /SAMPLE-001/);
    assert.doesNotMatch(message.body, /undefined|NaN|Invalid Date|\[object/);
    assert.ok(bookingEmailHtml(message).includes('>' + message.subject.split(' · ')[0] + '</h1>'));
    assert.match(bookingEmailHtml(message), /cid:booking-header/);
    assert.match(bookingEmailHtml(message,'preview'), /data:image\/jpeg;base64,/);
    assert.equal(sampleEmail(kind, day, id).body, message.body);
  }
});

test('pending reminders require a deadline and unpaid deposit, expiry takes precedence', () => {
  assert.deepEqual(dueEmails(pending, at('2027-05-01T08:01')), ['pending']);
  const now = at('2027-05-02T15:00');
  assert.deepEqual(dueEmails(pending, now - 1), []);
  assert.deepEqual(dueEmails(pending, now), ['reminder']);
  assert.deepEqual(dueEmails({ ...pending, holdUntil: undefined }, now), []);
  assert.deepEqual(dueEmails({ ...pending, deposits: [{ amount: pending.deposit }] }, now), []);
  assert.deepEqual(dueEmails(pending, at('2027-05-03T15:00')), ['expired']);
  assert.deepEqual(dueEmails({ ...pending, status: 'expired' }, at('2027-05-03T15:05')), ['expired']);
  assert.deepEqual(dueEmails(pending, at('2027-05-04T15:01')), []);
  const noDeadline = scheduledMessage('pending', { ...pending, holdUntil: undefined }, now);
  assert.doesNotMatch(noDeadline.body, /deadline/i);
});

test('only enrolled, eligible stays get Manila pre-arrival mail', () => {
  const now = at('2027-05-04T09:00');
  assert.deepEqual(dueEmails(stay, now-1), []);
  assert.deepEqual(dueEmails(stay, now), ['upcoming']);
  assert.deepEqual(dueEmails(stay, at('2027-05-05T08:59')), []);
  assert.deepEqual(dueEmails(stay, at('2027-05-05T09:00')), ['arrival']);
  assert.deepEqual(dueEmails(stay, at('2027-05-06T00:00')), []);
  for (const changes of [{status:'cancelled'}, {status:'no_show'}, {emailScheduleStartedAt:undefined},
    {checkedInAt: created}, {guestId:undefined}]) {
    assert.deepEqual(dueEmails({ ...stay, ...changes }, now), []);
  }
  assert.equal(scheduledMessage('upcoming', { ...stay,guest:{...stay.guest,email:''} }, now).status,'skipped');
});

test('post-stay mail uses recorded checkout and avoids stale messages', () => {
  const checkedOutAt = '2027-05-08T11:00:00+08:00';
  const past = { ...stay, checkedOutAt };
  assert.deepEqual(dueEmails(stay, at('2027-05-08T12:00')), []);
  assert.deepEqual(dueEmails(past, at('2027-05-08T11:59')), []);
  assert.deepEqual(dueEmails(past, at('2027-05-08T12:00')), ['thanks']);
  assert.deepEqual(dueEmails(past, at('2027-05-09T11:00')), ['review']);
  assert.deepEqual(dueEmails(past, at('2027-05-10T11:00')), []);
});

test('stay and payment summaries keep room counts, guest counts and money separate', () => {
  const update = sampleEmail('update', day, crypto.randomUUID());
  const html = bookingEmailHtml(update);
  assert.match(html, /3 guests<\/td>/);
  assert.match(html, /Sample Cove Villa<\/td>.*× 1<\/td>.*Sample Cottage 4<\/td>.*× 1<\/td>/s);
  assert.match(html, /Payment summary.*Total<\/td>.*Paid<\/td>.*Balance<\/td>/s);
  assert.doesNotMatch(html, /border-left:3px|background:#f2f7fc/);
  const custom = { ...update, body: update.body.replace('Sample Cove Villa', 'Cove, Sea & <Villa>')
    .replace('Balance:', 'Overpayment:').replace('Guests: 3\n', 'Guests: 1\n') };
  assert.match(bookingEmailHtml(custom), /Cove, Sea &amp; &lt;Villa&gt;/);
  assert.match(bookingEmailHtml(custom), /1 guest<\/td>/);
  assert.match(bookingEmailHtml(custom), /Overpayment<\/td>/);
  const cancellation = bookingEmailHtml(sampleEmail('cancellation', day, crypto.randomUUID()));
  assert.match(cancellation, /Original arrival/);
  assert.doesNotMatch(cancellation, /Payment summary/);
});
