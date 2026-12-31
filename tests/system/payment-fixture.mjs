import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { today } from '@internationalized/date';
import { guestCatalog } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { systemFixture, websitePort } from './fixture.mjs';

export async function paymentFixture(t, identity = {}) {
  const db = await systemFixture(t, { ...identity, payments: true });
  const { origin, pool, property, admin } = db;
  const [[id, slug]] = guestCatalog;
  const photo = crypto.randomUUID();
  db.concepts.set(photo, slug + '/1');
  const visit = { kind: 'day', start: 480, end: 1020 };
  const rates = [
    { kind: 'overnight', start: 840, end: 720, price: 500000 },
    { ...visit, price: 200000 },
  ];
  const rooms = [
    {
      id,
      name: 'Suite',
      photoIds: [photo],
      capacity: 2,
      physical: [
        { id: '101', name: '101' },
        { id: '102', name: '102' },
      ],
      occupancy: 2,
      nightlyPrice: 500000,
      rates,
    },
  ];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)", [property, admin, { rooms }]);
  const now = today('Asia/Manila');
  const day = now.toString();
  const hold = (days = 5) => {
    const arrival = now.add({ days }).toString();
    return {
      action: 'hold',
      token: crypto.randomUUID(),
      plan: 'deposit',
      accepted: true,
      arrival,
      departure: now.add({ days: days + 1 }).toString(),
      partySize: 2,
      guest: { name: 'Guest', email: 'guest@example.test', phone: '09171234567' },
      lines: [{ id: slug, quantity: 1, nightly: 500000, start: 840, end: 720 }],
      total: 500000,
      deposit: 250000,
    };
  };
  const arrival = hold().arrival;
  const dayVisit = {
    arrival,
    departure: arrival,
    visit,
    partySize: 1,
    expectedArrivalMinutes: 600,
    total: 200000,
    deposit: 100000,
    lines: [{ id: slug, quantity: 1, nightly: 200000, start: 480, end: 1020 }],
  };
  const site = 'http://127.0.0.1:' + websitePort;
  async function call(route, body, headers = {}, status = 200) {
    const response = await fetch(origin + '/functions/v1/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: site, ...headers },
      body: JSON.stringify(body),
    });
    const result = await response.text();
    assert.equal(response.status, status, route + ' ' + result);
    return result ? JSON.parse(result) : null;
  }
  const post = (body, status) => call('booking-checkout', body, {}, status);
  const staff = (action = { op: 'report' }, role = 'admin', status) =>
    call('operations-payments', { day, action }, { Authorization: 'Bearer qa-' + role }, status);
  const webhook = (body, secret = 'fixture', status = 200, time = Math.floor(Date.now() / 1000)) => {
    const mac = createHmac('sha256', secret)
      .update(time + '.' + JSON.stringify(body))
      .digest('hex');
    return call('paymongo-webhook', body, { 'Paymongo-Signature': 't=' + time + ',te=' + mac + ',li=' }, status);
  };
  const sessions = async () => await (await fetch(origin + '/test-sessions')).json();
  const paid = (id, amount = 250000) => ({
    id,
    attributes: {
      status: 'paid',
      amount,
      net_amount: amount - 1000,
      fee: 1000,
      currency: 'PHP',
      source: { type: 'gcash' },
      livemode: false,
    },
  });
  const event = (session, payment) => ({
    data: {
      id: 'evt_' + crypto.randomUUID(),
      attributes: {
        type: 'checkout_session.payment.paid',
        livemode: false,
        data: { id: session.id, attributes: { ...session.attributes, payments: [payment] } },
      },
    },
  });
  return { ...db, hold, dayVisit, call, post, staff, webhook, sessions, paid, event };
}
