import test from 'node:test';
import assert from 'node:assert/strict';
import { checkout, command } from '../guest-checkout/checkout.ts';
import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { availableUnits } from '../_shared/demo/preview-data.ts';
import { commitWithConfirmation } from '../_shared/demo/resend.ts';
import { dueEmails } from '../_shared/demo/email-templates.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { applyChange } from './actions.ts';

const [[id,slug]] = guestCatalog;
const room = { id, name:'Cottage', physical:[{id:'room101',name:'Room 101'}], occupancy:2, capacity:1, nightlyPrice:500000 };
const state = {rooms:[room],reservations:[]};
const date = '2027-01-10';
const now = Date.parse('2027-01-05');
const token = crypto.randomUUID();
const hold = { action:'hold',token,accepted:true,partySize:2,arrival:date,departure:'2027-01-12',
  guest:{name:'Demo Guest',email:'demo@example.test',phone:'09000000000'},total:1000000,deposit:500000,
  lines:[{id:slug,quantity:1,nightly:500000,start:840,end:720}] };
const pay = { action:'pay',token,amount:500000,currency:'PHP',plan:'deposit',outcome:'success' };
const run = (request,data = state,ms = 0) => checkout(command.parse(request),data,date,now+ms);
const saved = ({changes}) => ({...state,reservations:changes.reservations});

test('website checkout validates dates, prices, party, allowed rooms and terms',async () => {
  for (const patch of [{accepted:false},{source:'staff'},{arrival:'2027-02-31'},{lines:[]}])
    assert.equal(command.safeParse({...hold,...patch}).success,false);
  for (const patch of [{arrival:'2027-01-09'},{partySize:3},{total:1},{deposit:1},{lines:[{...hold.lines[0],id:'private'}]}])
    assert.ok((await run({...hold,...patch})).error);
  assert.equal(command.safeParse({...pay,currency:'USD'}).success,false);
});

test('a website hold consumes the final named unit and retries return the same booking',async () => {
  const first = await run(hold);
  const next = saved(first);
  const [r] = next.reservations;
  assert.equal(r.source,'website');
  assert.equal(r.units[0].assignment.unitId,'room101');
  assert.equal(availableUnits(room,hold,next.reservations),0);
  assert.deepEqual(await run(hold,next),{result:first.result});
  assert.ok((await run({...hold,token:crypto.randomUUID()},next)).error);
  assert.ok((await run({...pay,token:crypto.randomUUID()},next)).error);
  assert.ok((await run({...pay,amount:1},next)).error);
  assert.ok((await run({...pay,outcome:'declined'},next)).error);
  assert.equal(r.deposits.length,0);
});

test('deposit and full payment credit once and produce one simulated confirmation',async () => {
  for (const plan of ['deposit','full']) {
    const input = {...pay,plan,amount:plan === 'full' ? hold.total : hold.deposit};
    const paid = await run(input,saved(await run(hold)));
    assert.equal(paid.result.paid,input.amount);
    assert.equal(paid.result.status,'confirmed');
    assert.equal(paid.changes.communications.length,1);
    assert.equal(paid.changes.communications[0].status,'simulated');
    assert.equal(paid.changes.reservations[0].deposits.length,1);
    assert.deepEqual(await run(input,saved(paid)),{result:paid.result});
    assert.deepEqual(await run({action:'cancel',token},saved(paid)),{result:paid.result});
  }
});

test('cancelling or reaching the payment deadline releases once and late retries cannot restore rooms', async () => {
  const held = saved(await run(hold));
  for (const ended of [await run({action:'cancel',token},held),await run(pay,held,600000)]) {
    assert.ok(['cancelled','expired'].includes(ended.result.status));
    assert.equal(availableUnits(room,hold,saved(ended).reservations),1);
    assert.deepEqual(await run(pay,saved(ended)),{result:ended.result});
    assert.equal(ended.changes.communications.length,0);
  }
});

test('website schedules start at confirmation, including a staff deposit', async () => {
  const held = saved(await run(hold));
  const pending = held.reservations[0];
  assert.deepEqual(dueEmails(pending, now), []);
  assert.deepEqual(dueEmails(pending, now + 600000), []);
  const booking = saved(await run(pay, held, 1000)).reservations[0];
  assert.equal(booking.emailScheduleStartedAt, new Date(now + 1000).toISOString());
  const arrival = Date.parse(booking.arrival + 'T00:00:00+08:00');
  assert.deepEqual(dueEmails(booking, arrival - 39 * 3600000), ['upcoming']);
  assert.deepEqual(dueEmails(booking, arrival - 15 * 3600000), ['arrival']);
  const checkoutTime = Date.parse(booking.departure);
  const departed = {...booking, checkedOutAt:new Date(checkoutTime).toISOString()};
  assert.deepEqual(dueEmails(departed, checkoutTime + 3600000), ['thanks']);
  assert.deepEqual(dueEmails(departed, checkoutTime + 86400000), ['review']);

  const store = createWorkspace(date, 'Staff', false);
  store.setState(held);
  const payment = {kind:'payment', reference:pending.reference, payment:{amount:500000,reference:'manual'}};
  assert.equal(applyChange(store, payment).error, undefined);
  const start = store.getState().reservations[0].emailScheduleStartedAt;
  assert.ok(start);
  applyChange(store, {...payment, payment:{amount:500000,reference:'balance'}});
  assert.equal(store.getState().reservations[0].emailScheduleStartedAt, start);
  assert.equal(store.getState().communications.length, 1);
});

test('only the winning website save submits a confirmation to the test inbox', async () => {
  const held = saved(await run(hold));
  const mailbox = 'test-inbox@example.test';
  let committed = false;
  const sends = [];
  const results = [];
  async function attempt() {
    const paid = await run(pay,held);
    const message = paid.changes.communications[0];
    return commitWithConfirmation(message, 'key', mailbox, async () => {
      assert.equal(message.status, 'pending');
      assert.equal(message.testRecipient, mailbox);
      if (committed) return false;
      committed = true;
      return true;
    }, async (id,outcome) => {
      results.push({id,outcome});
      return {error:null,data:true};
    }, async (_, options) => {
      assert.ok(committed);
      const body = JSON.parse(options.body);
      assert.deepEqual(body.to, [mailbox]);
      assert.match(body.text, /Total: .*10,000.*\nPaid: .*5,000.*\nBalance: .*5,000/);
      sends.push(body.tags[0].value);
      return Response.json({id:'provider-id'});
    });
  }
  const attempts = await Promise.all([attempt(),attempt()]);
  assert.equal(attempts.filter(a => a.committed).length, 1);
  assert.equal(sends.length, 1);
  assert.deepEqual(results, [{id:sends[0], outcome:{status:'accepted',providerId:'provider-id'}}]);
});

test('missing configuration and provider failure never undo a paid website stay', async () => {
  const held = saved(await run(hold));
  for (const mailbox of [undefined, 'bad', 'test-inbox@example.test']) {
    const paid = await run(pay,held);
    const message = paid.changes.communications[0];
    let sends = 0;
    const result = await commitWithConfirmation(message,'key',mailbox,async()=>true,
      async()=>({data:true,error:null}),async()=>{ sends++; throw Error('timeout'); });
    assert.equal(result.committed,true);
    assert.equal(paid.result.status,'confirmed');
    assert.equal(message.status, mailbox?.includes('@') ? 'unknown' : 'simulated');
    assert.equal(sends, mailbox?.includes('@') ? 1 : 0);
    assert.deepEqual(await run(pay,saved(paid)),{result:paid.result});
  }
});

test('a staff edit cannot turn a website checkout into an indefinite hold', async () => {
  const started = Date.now();
  const held = saved(await checkout(hold, state, date, started));
  const [pending] = held.reservations;
  const store = createWorkspace(date, 'Staff', false);
  store.setState(held);
  const draft = { guest:pending.guest, arrival:pending.arrival, departure:pending.departure,
    schedule:pending.schedule, partySize:1, quantities:{[id]:1} };
  const edit = applyChange(store, {kind:'edit',reference:pending.reference,draft});
  assert.equal(edit.error, undefined);
  const updated = store.getState();
  assert.equal(updated.reservations[0].partySize, 1);
  assert.equal(updated.reservations[0].holdUntil, pending.holdUntil);
  assert.equal((await checkout(pay, updated, date, started + 600000)).result.status, 'expired');
  store.setState({reservations:[{...updated.reservations[0],holdUntil:new Date(0).toISOString()}]});
  store.getState().expireHolds();
  assert.equal(store.getState().reservations[0].activity[0].message, 'Website hold expired');
});
