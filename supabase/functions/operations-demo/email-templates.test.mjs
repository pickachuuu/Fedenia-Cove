import assert from 'node:assert/strict';
import test from 'node:test';
import { dueEmails, sampleEmail, scheduledMessage, templateKinds } from '../_shared/demo/email-templates.ts';
import { bookingEmailHtml } from '../_shared/demo/booking-email.ts';
import { sampleReservations } from '../_shared/demo/preview-data.ts';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { coverChoices, emailCovers } from '../_shared/demo/email-covers.ts';
import { recordRequest } from '../_shared/demo/requests.ts';
import { makeConfirmation } from '../_shared/demo/communications.ts';
import { sendTestConfirmation } from '../_shared/demo/resend.ts';

const day = '2027-05-06';
const sample = sampleReservations(day)[0];
const at = local => Date.parse(local + ':00+08:00');
const created = '2027-05-01T08:00:00+08:00';
const stay = { ...sample, guestId: 'profile', emailScheduleStartedAt: created };
const pending = { ...stay, status: 'pending', deposits: [], holdUntil: '2027-05-03T15:00:00+08:00' };

test('all gallery samples are fictional and render matching email headings and header images', () => {
  assert.equal(templateKinds.length, 14);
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
    assert.match(bookingEmailHtml(message), /cid:booking-cove/);
    assert.match(bookingEmailHtml(message,'preview'), /data:image\/png;base64,/);
    assert.match(bookingEmailHtml(message,'preview'), /data:image\/jpeg;base64,/);
    assert.equal(sampleEmail(kind, day, id).body, message.body);
  }
});

test('stay stamp counts calendar nights and skips unknown and same-day ranges', () => {
  const message = sampleEmail('confirmation', day, crypto.randomUUID());
  const render = end => bookingEmailHtml({ ...message, body: message.body.replace('May 15, 2027', end) });
  assert.match(render('May 14, 2027'), />1<\/span><br>night\s/);
  assert.match(render('Jun 1, 2027'), />19<\/span><br>nights/);
  assert.doesNotMatch(render('May 13, 2027'), /<br>night/);
  assert.doesNotMatch(render('Unknown'), /<br>night/);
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
  assert.match(html, /Sample Cove Villa<\/td>.*× 1<\/td>.*Sample Guest Room<\/td>.*× 1<\/td>/s);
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

const spaces = [...guestCatalog.keys()].slice(0, 2).map((id, index) => ({
  id, name: ['Villa & Spa', 'Beach Cottage'][index], nightlyPrice: 500000,
  physical: [{id: 'unit-1'}], photoIds: [crypto.randomUUID(), crypto.randomUUID()],
}));
const [villa, cottage] = spaces;
const chosen = { ...stay, units: [cottage, villa, cottage].map(room => ({type:room.id, name:room.name})) };

test('stay templates preview published room covers with quantities and escaped names', () => {
  for (const kind of templateKinds) {
    const message = sampleEmail(kind, day, crypto.randomUUID(), spaces);
    const covers = emailCovers(message, spaces);
    if (kind === 'access') {
      assert.deepEqual(covers, []);
      continue;
    }
    assert.equal(covers.length, 2);
    const html = bookingEmailHtml(message, 'preview', covers.map(id => 'data:image/webp;base64,' + id));
    assert.equal(html.match(/data:image\/webp/g)?.length, 2);
    assert.match(html, /Villa &amp; Spa/);
    assert.match(html, /Beach Cottage/);
  }
  const message = scheduledMessage('arrival', chosen, created);
  assert.deepEqual(coverChoices(message, spaces), [cottage.photoIds, villa.photoIds]);
  assert.deepEqual(coverChoices({body:message.body}, spaces), [cottage.photoIds, villa.photoIds]);
  assert.deepEqual(coverChoices(message, [{...villa, facility:true}, {...cottage,id:'other'}]), [[], []]);
  assert.deepEqual(coverChoices(message, [{...cottage,name:'Renamed'}]), [cottage.photoIds, []]);
});

test('previously saved date ranges still display matching thumbnails and scheduled times', () => {
  const body = 'Maayong adlaw!\n\nYour stay\n\nBooking reference: OLD-01\n2 × Beach Cottage, 1 × Villa & Spa\n' +
    'May 6, 2027 at 2:00 PM – May 8, 2027 at 12:00 PM\nGuests: 4';
  const message = { subject:'Upcoming stay · OLD-01', kind:'upcoming', body };
  const ids = emailCovers(message, spaces);
  assert.deepEqual(ids, [cottage.photoIds[0],villa.photoIds[0]]);
  const html = bookingEmailHtml(message,'email',ids.map(id=>'cid:'+id));
  assert.ok(ids.every(id=>html.includes('cid:'+id)));
  assert.match(html,/2:00 PM.*12:00 PM.*4 guests/s);
  assert.deepEqual(emailCovers(message,[...spaces,{...villa,id:'ambiguous'}]),[cottage.photoIds[0],undefined]);
});

test('all templates embed exactly the preview images in outgoing messages, including offline samples', async () => {
  for (const kind of templateKinds) {
    const message = sampleEmail(kind, day, crypto.randomUUID());
    const preview = bookingEmailHtml(message, 'preview');
    const mailbox = 'test@example.test';
    let payload;
    await sendTestConfirmation({ ...message, testRecipient: mailbox, status: 'pending' }, 'test', mailbox,
      async (_, options) => {
        payload = JSON.parse(options.body);
        return Response.json({id:'test'});
      });
    const sources = [...payload.html.matchAll(/src="cid:([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(sources, payload.attachments.map(image => image.content_id), kind);
    assert.equal(sources.length, kind === 'access' ? 2 : 4, kind);
    for (const {content} of payload.attachments) assert.ok(preview.includes(content));
    assert.doesNotMatch(payload.html, /data:image|storage\/v1/);
    if (kind !== 'access') {
      assert.match(payload.html, /\d guests/);
      assert.doesNotMatch(bookingEmailHtml({...message, guestId:'real'}), /cid:sample-/);
    }
  }
});

test('a change or cancellation decision illustrates the booked rooms, even after a rename', () => {
  for (const type of ['modify', 'cancel']) {
    const {communication} = recordRequest(chosen, {type, status:'declined', response:'Keep <existing> stay.'}, 'Staff');
    assert.deepEqual(coverChoices(communication, [villa, {...cottage,name:'New'}]), [cottage.photoIds,villa.photoIds]);
    const html = bookingEmailHtml(communication, 'preview', ['data:image/webp;base64,AAA','data:image/webp;base64,BBB']);
    assert.match(html,/request · declined/);
    assert.match(html,/AAA.*Beach Cottage.*BBB.*Villa &amp; Spa/s);
    assert.match(html,/Keep &lt;existing&gt; stay/);
  }
});

test('email attaches only selected covers, once per room type, tolerating a failed download', async () => {
  const mailbox = 'demo@example.test';
  const message = {...makeConfirmation(chosen, 'Staff', 'automatic', crypto.randomUUID()), status:'pending', testRecipient:mailbox};
  const downloads = [];
  let body;
  await sendTestConfirmation(message, 'test', mailbox, async (_, options) => {
    body = JSON.parse(options.body);
    return Response.json({ id:'sent' });
  }, { rooms:spaces, thumbnail:async id => {
    downloads.push(id);
    if (villa.photoIds.includes(id)) throw Error('missing');
    return new Uint8Array([1,2,3]);
  }});
  assert.deepEqual(downloads, [cottage.photoIds[0],...villa.photoIds]);
  assert.match(body.html, /cid:room-0[^]*Beach Cottage[^]*× 2[^]*Villa &amp; Spa/);
  assert.doesNotMatch(body.html, /cid:room-1|https:|storage\/v1/);
  assert.deepEqual(body.attachments.filter(a=>a.content_id.startsWith('room-')).map(a=>a.content), ['AQID']);
});

test('private access previews and test sends contain no usable token or guest details', () => {
  const sample = sampleEmail('access', day, crypto.randomUUID(), spaces);
  assert.doesNotMatch(sample.body, /https?:|Alex Cruz|Villa/);
  for (const mode of ['preview', 'email']) {
    const html = bookingEmailHtml(sample, mode);
    assert.match(html, /Private access/);
    assert.match(html, /Open my booking/);
    assert.match(html, /15 minutes/);
    assert.match(html, /sample link is inactive/);
    assert.doesNotMatch(html, /href=|Your stay|Payment summary/);
  }
});

test('website actions stay inside the email and previews do not navigate', () => {
  const url = 'https://example.test/manage-booking/';
  for (const kind of ['confirmation', 'update']) {
    const sample = sampleEmail(kind, day, crypto.randomUUID());
    const html = bookingEmailHtml(sample, 'email', [], url);
    assert.equal(html.split('href="' + url + '"').length, 2);
    assert.ok(html.indexOf('href=') < html.indexOf('All times are Philippine'));
    const preview = bookingEmailHtml(sample, 'preview', [], url);
    assert.match(preview, />Manage Booking<\/span>/);
    assert.doesNotMatch(preview, /href=/);
  }
});

test('request replies retain the decision, reference and escaped staff response', () => {
  const html = bookingEmailHtml({kind: 'update', subject: 'Change request · approved · FC-02',
    body: 'Change request · approved\n\nBooking FC-02\n\nUpdated <stay>\n\nOpen Manage Booking on the resort website to review your reservation.'});
  assert.match(html, /cid:booking-cove/);
  assert.match(html, /Booking reference: FC-02/);
  assert.match(html, /Change request · approved/);
  assert.match(html, /Updated &lt;stay&gt;/);
});

test('legacy private links remain clickable in mail and never expose a token in preview', () => {
  const link = 'https://example.test/manage-booking/#' + crypto.randomUUID();
  const message = { subject: 'Manage your booking · FC-12', body: 'Booking reference: FC-12\n\nOpen within 15 minutes.\n\n' + link };
  assert.ok(bookingEmailHtml(message).includes('href="' + link + '"'));
  assert.ok(!bookingEmailHtml(message, 'preview').includes(link));
});

test('the original two-paragraph access email uses a filled button with no invented reference', () => {
  const link = 'https://example.test/manage-booking/#' + crypto.randomUUID();
  const message = { subject: 'Manage your booking', body: 'Open your reservation within 15 minutes. This link works once.\n\n' + link };
  const html = bookingEmailHtml(message);
  assert.ok(html.includes('href="' + link + '"'));
  assert.match(html, /bgcolor="#1256a0"[^>]*><a [^>]*text-decoration:none/);
  assert.doesNotMatch(html, /Booking reference|undefined/);
  assert.ok(!bookingEmailHtml(message, 'preview').includes(link));
});

test('day confirmations and reminders distinguish reserved hours from estimated arrival', () => {
  const visit = {...stay, arrival:day, departure:day, schedule:{kind:'day',start:480,end:1020}, expectedArrivalMinutes:600};
  for (const message of [makeConfirmation(visit,'Staff','automatic',crypto.randomUUID()), scheduledMessage('arrival',visit,Date.parse(created))]) {
    assert.match(message.body,/Expected arrival: 10:00 AM/);
    assert.match(message.body,/8:00 AM/);
    assert.match(message.body,/5:00 PM/);
    assert.match(bookingEmailHtml(message),/Your visit/);
  }
});
