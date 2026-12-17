import { bookingEmailHtml } from '../_shared/demo/booking-email.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingUpdate, confirmationContent, confirmationError, makeConfirmation } from '../_shared/demo/communications.ts';
import { formatMoney } from '../_shared/demo/preview-data.ts';

function booking() {
  return {
    guestId: 'guest-1', reference: 'FC-001', status: 'confirmed',
    guest: { name: 'Alex', email: 'alex@example.com', phone: 'private phone' },
    arrival: '2027-04-01', departure: '2027-04-02', partySize: 2,
    units: [{ type: 'room', name: 'Suite' }], total: 400000,
    deposits: [{ amount: 200000, paymentReference: 'private payment reference' }],
    activity: [{ message: 'internal activity' }],
  };
}

test('automatic confirmation preserves the reservation snapshot without internal fields', () => {
  const reservation = booking();
  const message = makeConfirmation(reservation, 'Admin', 'automatic', 'first');
  assert.equal(message.status, 'simulated');
  assert.equal(message.guestId, reservation.guestId);
  assert.equal(message.reference, reservation.reference);
  assert.ok(message.body.includes('Balance: ' + formatMoney(200000)));
  assert.doesNotMatch(JSON.stringify(message), /private|internal/);
  reservation.guest.email = 'revised@example.com';
  reservation.units[0].name = 'Villa';
  const resent = makeConfirmation(reservation, 'Staff member', 'manual', 'second');
  assert.equal(resent.recipient, 'revised@example.com');
  assert.equal(resent.actor, 'Staff member');
  assert.equal(resent.origin, 'manual');
  assert.match(resent.body, /Villa/);
  assert.equal(message.recipient, 'alex@example.com');
  assert.match(message.body, /Suite/);
});

test('missing or invalid email skips simulation and allows a corrected reservation', () => {
  for (const email of ['', 'invalid']) {
    const reservation = booking();
    reservation.guest.email = email;
    assert.match(confirmationError(reservation), /valid email/);
    assert.equal(makeConfirmation(reservation, 'Admin', 'automatic', 'first').status, 'skipped');
    reservation.guest.email = 'corrected@example.com';
    assert.equal(confirmationError(reservation), undefined);
  }
});

test('only confirmed stays before checkout qualify', () => {
  for (const status of ['pending', 'expired', 'cancelled', 'no_show']) {
    assert.ok(confirmationError({ ...booking(), status }));
  }
  assert.ok(confirmationError({ ...booking(), checkedOutAt: '2027-04-02T04:00:00Z' }));
});

test('day visits retain actual dates and times, exclusive label and overpayment', () => {
  const reservation = booking();
  const preview = confirmationContent({
    ...reservation, wholeResort: true, departure: reservation.arrival,
    schedule: { kind: 'day', start: 480, end: 1020 }, total: 100000,
  });
  assert.match(preview.body, /Entire resort/);
  assert.match(preview.body, /8:00/);
  assert.match(preview.body, /5:00/);
  assert.ok(preview.body.includes('Overpayment: ' + formatMoney(100000)));
});

test('a preview formatting error records failure without blocking the booking', () => {
  const result = makeConfirmation({ ...booking(), departure: 'invalid' }, 'Admin', 'automatic', 'first');
  assert.equal(result.status, 'failed');
  assert.doesNotMatch(result.body, /RangeError|private/);
});

test('update previews show the new accommodation, omit internal changes and respect eligibility', () => {
  const previous = booking();
  const changed = { ...previous, units: [{ type: 'room', name: 'Villa & Suite' }] };
  const record = bookingUpdate(previous, changed, 'Admin');
  assert.match(bookingEmailHtml(record), /Booking update<\/h1>/);
  assert.match(bookingEmailHtml(record), /Villa &amp; Suite/);
  assert.equal(bookingUpdate(previous, { ...previous, activity: [] }, 'Admin'), undefined);
  assert.equal(bookingUpdate(previous, { ...changed, checkedOutAt: '2027-04-02' }, 'Admin'), undefined);
  assert.equal(bookingUpdate(previous, { ...changed, status: 'cancelled' }, 'Admin'), undefined);
  assert.equal(bookingUpdate(previous, { ...changed, guest: { ...changed.guest, email: '' } }, 'Admin').status, 'skipped');
});
