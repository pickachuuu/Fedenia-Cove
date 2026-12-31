import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentFixture } from './payment-fixture.mjs';

test('two different hosted checkouts racing for the last room only open one payable session', async t => {
  const {origin,hold,post,sessions,snapshot} = await paymentFixture(t);
  await post(hold()); // One of two units is already held.
  const [first] = await sessions();
  const responses = await Promise.all([hold(),hold()].map(body =>
    fetch(origin+'/functions/v1/booking-checkout',{
      method:'POST',headers:{Origin:new URL(first.attributes.success_url).origin,'Content-Type':'application/json'},
      body:JSON.stringify(body),
    })));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const results = await Promise.all(responses.map(r=>r.json()));
  assert.equal(results.filter(r=>r.checkoutUrl).length,1);
  assert.equal((await sessions()).length,2);
  const {reservations} = await snapshot();
  assert.equal(reservations.length,2);
  assert.equal(new Set(reservations.map(r=>r.units[0].assignment.unitId)).size,2);
});

test('failure at confirmation enqueue rolls back both allocations and a worker replay recovers once', async t => {
  const {post,hold,dayVisit,sessions,pool,webhook,event,paid,snapshot,call,expectRpcFailure} = await paymentFixture(t);
  await post({...hold(),dayVisit});
  const [session] = await sessions();
  const before = await snapshot();
  const message = event(session,paid('pay_rollback',350000));
  // Fail the last write inside payment_store on this disposable cluster only.
  await pool.query('alter table operations_demo.payment_mail add constraint qa_outage check(false)');
  await webhook(message);
  expectRpcFailure(/payment_mail.*qa_outage/);
  assert.deepEqual(await snapshot(),before);
  assert.equal((await pool.query('select * from operations_demo.payments')).rowCount,0);
  assert.equal((await pool.query('select * from operations_demo.payment_allocations')).rowCount,0);
  assert.equal((await pool.query('select * from operations_demo.payment_events where processed_at is null')).rowCount,1);
  await pool.query('alter table operations_demo.payment_mail drop constraint qa_outage');
  await call('payment-reconciliation',{},{Authorization:'Bearer schedule'});
  await webhook(message);
  const {reservations,communications} = await snapshot();
  assert.ok(reservations.every(r=>r.status==='confirmed' && r.deposits.length===1));
  assert.equal(reservations.reduce((total,r)=>total+r.deposits[0].amount,0),350000);
  assert.equal(communications.length,2);
  assert.equal((await pool.query('select * from operations_demo.payments')).rowCount,1);
  assert.equal((await pool.query('select * from operations_demo.payment_allocations')).rowCount,2);
});

test('signed PayMongo checkout, combined allocation, admin refunds and review', async (t) => {
  const { hold, dayVisit, post, call, staff, webhook, sessions, paid, event, snapshot, pool, origin } =
    await paymentFixture(t);
  const input = { ...hold(), dayVisit };
  const status = { action: 'status', token: input.token };
  await post({ ...input, amount: 1 }, 400);
  await post({ action: 'pay', outcome: 'success' }, 400);
  await post({ action: 'pay-change' }, 400);
  await call('guest-checkout', input, { 'X-Demo-Key': 'test-checkout' }, 403);
  const [first, second] = await Promise.all([post(input), post(input)]);
  assert.equal(first.checkoutUrl, second.checkoutUrl);
  await post(hold(), 409);
  const [s] = await sessions();
  assert.equal((await sessions()).length, 1);
  assert.equal(s.attributes.line_items[0].amount, 350000);
  assert.equal(s.attributes.success_url.includes(input.token), false);
  const notification = event(s, paid('pay_one', 350000));
  await webhook(notification, 'wrong', 401);
  await webhook(notification, 'fixture', 401, 1);
  await webhook(
    { data: { ...notification.data, attributes: { ...notification.data.attributes, livemode: true } } },
    'fixture',
    400
  );
  assert.equal((await post(status)).paid, 0);
  await Promise.all([webhook(notification), webhook(notification), webhook(event(s, paid('pay_one', 350000)))]);
  assert.equal((await post(status)).paid, 350000);
  const data = await snapshot();
  assert.deepEqual(data.reservations.map((r) => r.deposits[0].amount).sort(), [100000, 250000]);
  assert.equal(data.communications.length, 2);
  const confirmations = await (await fetch(origin + '/test-mail')).json();
  assert.equal(confirmations.length, 2);
  for (const message of confirmations) {
    assert.deepEqual(message.inlineImages, ['booking-header','booking-cove','room-0']);
  }
  const report = await staff();
  assert.equal(report.payments.length, 1);
  assert.equal(report.payments[0].net, 349000);
  assert.equal((await staff(undefined, 'session')).payments[0].net, undefined);
  const update = {
    data: {
      id: 'evt_ref',
      attributes: {
        livemode: false,
        type: 'payment.refund.updated',
        data: {
          id: 'ref_1',
          attributes: {
            payment_id: 'pay_one',
            currency: 'PHP',
            status: 'succeeded',
            amount: 75000,
            updated_at: Math.floor(Date.now() / 1000),
          },
        },
      },
    },
  };
  await webhook(update);
  await webhook(update);
  assert.equal((await post(status)).paid, 350000);
  const allocation = { op: 'allocate', id: 'ref_1', allocations: { [first.reference]: 75000 } };
  await staff(allocation, 'session', 403);
  await staff(allocation);
  await staff(allocation);
  assert.equal((await post(status)).paid, 275000);
  const settlement = { op: 'settle', amount: 274000, reference: 'batch_1' };
  assert.equal((await staff(settlement)).settlement.amount, 274000);
  assert.equal((await staff(undefined, 'session')).settlement, undefined);
  await webhook(event(s, paid('pay_two', 350000)));
  assert.equal((await post(status)).paymentReview.amount, 350000);
  const resolve = { op: 'resolve', id: 'pay_two', outcome: 'Returned in dashboard' };
  await staff(resolve, 'session', 403);
  await staff(resolve);
  assert.equal((await post(status)).paymentReview.closed, true);
  assert.equal((await pool.query('select count(*)::int n from operations_demo.payment_allocations')).rows[0].n, 2);
});

test('recovery, expiry and mismatch never restore inventory or duplicate credit', async (t) => {
  const { hold, post, call, staff, webhook, sessions, paid, event, origin, pool, snapshot } = await paymentFixture(t);
  const full = { ...hold(), plan: 'full' };
  await post(full);
  const [s] = await sessions();
  await fetch(origin + '/test-sessions', {
    method: 'POST',
    body: JSON.stringify({ id: s.id, payment: paid('pay_full', 500000) }),
  });
  await pool.query('update operations_demo.payment_attempts set next_check=now()');
  await call('payment-reconciliation', {}, {}, 403);
  await call('payment-reconciliation', {}, { Authorization: 'Bearer schedule' });
  await webhook(event(s, paid('pay_full', 500000)));
  assert.equal((await post({ action: 'status', token: full.token })).paid, 500000);
  const other = hold(7);
  await post(other);
  await post({ action: 'cancel', token: other.token });
  const cancelled = (await sessions())[1];
  assert.equal(cancelled.attributes.status, 'expired');
  await webhook(event(cancelled, paid('pay_late')));
  const wrong = hold(9);
  await post(wrong);
  await webhook(event((await sessions())[2], paid('pay_wrong', 1)));
  const report = await staff();
  assert.deepEqual(
    report.payments
      .filter((p) => !p.credited)
      .map((p) => p.reason)
      .sort(),
    ['Late or cancelled payment', 'Payment details differ']
  );
  assert.equal((await snapshot()).reservations.filter((r) => r.status === 'confirmed').length, 1);
});

test('lost session response, pause, early notification and mail retry use one attempt', async (t) => {
  const { origin, call, post, hold, webhook, sessions, event, paid, pool, snapshot } = await paymentFixture(t);
  const outage = (options) => fetch(origin + '/test-outage', { method: 'POST', body: JSON.stringify(options) });
  const sweep = () => call('payment-reconciliation', {}, { Authorization: 'Bearer schedule' });
  const input = hold();
  await outage({ create: true });
  await post(input, 503);
  const [s] = await sessions();
  const charge = paid('pay_retry');
  charge.attributes.source.type = 'card';
  const message = event(s, charge);
  await webhook(message);
  assert.equal((await snapshot()).reservations[0].status, 'pending');
  const resumed = await post(input);
  assert.equal(resumed.checkoutUrl, s.attributes.checkout_url);
  assert.equal((await sessions()).length, 1);
  await outage({ enabled: false, mail: true });
  await post(hold(10), 409);
  await sweep();
  const booking = await snapshot();
  assert.equal(booking.reservations[0].status, 'confirmed');
  assert.equal(booking.reservations[0].deposits[0].method, 'card');
  assert.equal(booking.communications.length, 1);
  await pool.query('update operations_demo.payment_mail set next_try=now()');
  await sweep();
  await webhook(message);
  assert.equal((await snapshot()).communications[0].status, 'accepted');
  assert.equal((await (await fetch(origin + '/test-mail')).json()).length, 1);
});

test('staff receipt wins while provider is processing, and a delayed callback cannot take inventory back', async (t) => {
  const { call, hold, post, webhook, sessions, event, paid, staff, snapshot, pool, property } = await paymentFixture(t);
  const input = hold();
  const receipt = await post(input);
  const [s] = await sessions();
  const offline = await call(
    'operations-demo',
    {
      version: (await snapshot()).version,
      change: { kind: 'payment', reference: receipt.reference, payment: { amount: 250000, reference: 'desk-1' } },
    },
    { Authorization: 'Bearer qa-session' }
  );
  assert.ok(offline.snapshot);
  await webhook(event(s, paid('pay_after_desk')));
  assert.equal((await snapshot()).reservations[0].deposits.length, 1);
  assert.equal((await staff()).payments[0].credited, false);
  const delayed = hold(8);
  const second = await post(delayed);
  const lateSession = (await sessions())[1];
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      "update operations_demo.payment_attempts set deadline=clock_timestamp()+interval '0.25 seconds' where reference=$1",
      [second.reference]
    );
    await client.query('select version from operations_demo.revisions where property_id=$1 for update', [property]);
    const result = webhook(event(lateSession, paid('pay_deadline')));
    await client.query('select pg_sleep(0.35)');
    await client.query('commit');
    await result;
  } finally {
    client.release(true);
  }
  const late = (await staff()).payments.find((p) => p.id === 'pay_deadline');
  assert.equal(late.reason, 'Late or cancelled payment');
  assert.equal(late.credited, false);
});

test('standalone day visit, unsupported currency, refund status ordering and reserved receipt names', async (t) => {
  const { hold, dayVisit, post, webhook, sessions, paid, event, staff, snapshot, call } = await paymentFixture(t);
  const input = { ...hold(), ...dayVisit };
  const receipt = await post(input);
  const [session] = await sessions();
  const p = paid('pay_visit', 100000);
  p.attributes.source.type = 'paymaya';
  await webhook(event(session, p));
  const refund = (status) => ({
    data: {
      id: 'evt_' + status,
      attributes: {
        type: 'payment.refund.updated',
        livemode: false,
        data: {
          id: 'ref_visit',
          attributes: {
            currency: 'PHP',
            payment_id: 'pay_visit',
            reason: 'requested_by_customer',
            amount: 25000,
            status,
            updated_at: Math.floor(Date.now() / 1000),
          },
        },
      },
    },
  });
  await webhook(refund('processing'));
  assert.equal((await snapshot()).reservations[0].deposits.length, 1);
  await webhook(refund('succeeded'));
  await webhook(refund('failed'));
  const result = await post({ action: 'status', token: input.token });
  assert.equal(result.paid, 75000);
  const verify = { op: 'verify', id: 'pay_visit' };
  await staff(verify, 'session', 403);
  await staff(verify);
  await staff(verify);
  assert.equal((await post({ action: 'status', token: input.token })).paid, 70000);
  const refused = await call(
    'operations-demo',
    {
      version: (await snapshot()).version,
      change: {
        kind: 'payment',
        reference: receipt.reference,
        payment: { amount: 1, reference: 'PM:pay_test:receipt' },
      },
    },
    { Authorization: 'Bearer qa-session' }
  );
  assert.ok(refused.error);
  await post(hold(9));
  const foreign = paid('pay_wrong_currency');
  foreign.attributes.currency = 'USD';
  await webhook(event((await sessions())[1], foreign));
  const report = await staff();
  assert.equal(report.payments.find((p) => p.id === 'pay_wrong_currency').credited, false);
  assert.equal(report.payments.find((p) => p.id === 'pay_visit').refunds[0].status, 'succeeded');
});

test('early provider expiry releases both original holds without waiting for a guest status poll', async t => {
  const {post, hold, dayVisit, sessions, origin, pool, call, snapshot, webhook, event, paid, staff} = await paymentFixture(t);
  const input = {...hold(), dayVisit};
  await post(input);
  const [session] = await sessions();
  await fetch(origin + '/test-sessions', {method:'POST',body:JSON.stringify({id:session.id,expired:true})});
  await pool.query('update operations_demo.payment_attempts set next_check=now()');
  await call('payment-reconciliation', {}, {Authorization:'Bearer schedule'});
  assert.deepEqual((await snapshot()).reservations.map(r => r.status),['expired','expired']);
  await post({...hold(),dayVisit});
  await webhook(event(session,paid('pay_old',350000)));
  assert.equal((await staff()).payments[0].credited,false);
  assert.equal((await snapshot()).communications.length,0);
});

test('flat refund events in the same second retain the terminal status and debit once', async (t) => {
  const {post, hold, sessions, webhook, event, paid, staff, snapshot} = await paymentFixture(t);
  await post(hold());
  const [session] = await sessions();
  await webhook(event(session, paid('pay_same_second')));
  const at = Math.floor(Date.now()/1000);
  const update = status => ({data:{type:'payment.refund.updated',livemode:false,
    data:{id:'ref_same_second',attributes:{payment_id:'pay_same_second', amount:50000,
      currency:'PHP',updated_at:at,status}}}});
  await webhook(update('processing'));
  await webhook(update('succeeded'));
  await webhook(update('succeeded'));
  await webhook(update('processing'));
  const [refund] = (await staff()).payments[0].refunds;
  assert.equal(refund.status,'succeeded');
  assert.deepEqual((await snapshot()).reservations[0].deposits.map(p=>p.amount),[-50000,250000]);
});

test('minimal V2 response and flat signed checkout event still require matching settlement details', async (t) => {
  const { post, hold, sessions, paid, webhook, staff } = await paymentFixture(t);
  const input = hold();
  await post(input);
  const [session] = await sessions();
  const payment = paid('pay_qr');
  payment.attributes.source.type = 'qrph';
  const data = {
    type: 'checkout_session.payment.paid',
    livemode: false,
    organization_id: 'org_test',
    data: { id: session.id, attributes: { ...session.attributes, payments: [payment] } },
  };
  await webhook({ data: { ...data, organization_id: 'org_wrong' } }, 'fixture', 400);
  await webhook({ event_type: 'send.webhook', data });
  assert.equal((await post({ action: 'status', token: input.token })).paid, 250000);
  assert.equal((await staff()).payments[0].method, 'qrph');

  await post(hold(8));
  const second = (await sessions())[1];
  await webhook({ data: { ...data, data: { id: second.id, attributes: { payments: [paid('pay_missing_ref')] } } } });
  assert.equal((await staff()).payments.find((p) => p.id === 'pay_missing_ref').credited, false);
});
