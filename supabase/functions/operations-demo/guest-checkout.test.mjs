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

test('a checkout token can only replay the same guest, rooms, rates, terms and extras', async () => {
  const next = saved(await run(hold));
  const [line] = hold.lines;
  const other = [...guestCatalog.values()][1];
  const changes = [
    {lines:[{...line, id:other}]}, {lines:[{...line, quantity:2}]}, {lines:[line,line]},
    {lines:[{...line, nightly:1}]}, {lines:[{...line, start:600}]},
    {version:2}, {selection:{code:'NEW'}}, {selection:{extras:{[crypto.randomUUID()]:1}}},
    {guest:{...hold.guest,name:'Another guest'}}, {guest:{...hold.guest,phone:'09123456789'}},
  ];
  for (const patch of changes) assert.ok((await run({...hold,...patch},next)).error, JSON.stringify(patch));
  assert.ok((await run({...hold, version:1,selection:{extras:{}}},next)).result);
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
    const review = ended.result.paymentReview ? ended : await run(pay,saved(ended));
    assert.deepEqual(review.result.paymentReview, { amount: pay.amount, closed: false });
    assert.equal(review.result.status, ended.result.status);
    assert.equal(review.result.paid, 0);
    assert.equal(review.changes.notifications.length, 1);
    assert.equal(review.changes.reservations[0].requests[0].type, 'checkout');
    assert.deepEqual(await run(pay,saved(review)),{result:review.result});
    assert.equal(review.changes.communications.length,0);
    assert.equal(availableUnits(room,hold,saved(review).reservations),1);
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

test('guest booking blocks new activities and preserves existing ones alongside regular add-ons', async () => {
  const { manage } = await import('../guest-checkout/manage.ts');
  const { publicAddons } = await import('../_shared/demo/requests.ts');
  const { activityError } = await import('../guest-checkout/activities.ts');
  const ride = {id:crypto.randomUUID(), category:'activity', basis:'booking', enabled:true, rooms:[]};
  const breakfast = {...ride, id:crypto.randomUUID(), category:'addon'};
  const policy = {catalog:{addons:[ride,breakfast]}};
  const selection = {extras:{[ride.id]:1}};
  const data = {...state,policy};
  assert.deepEqual(publicAddons(policy,[room]).map(a=>a.id),[breakfast.id]);
  assert.match((await run({...hold,selection},data)).error,/activities/);
  assert.match(manage({action:'price',input:{selection}},data,date).error,/activities/);
  assert.equal(activityError(policy,{extras:{[breakfast.id]:1},code:'COVE'}),undefined);
  const original = {selection};
  assert.equal(activityError(policy,selection,original),undefined);
  assert.match(activityError(policy,{extras:{[ride.id]:2}},original).error,/activities/);
  assert.match(activityError(policy,{},original).error,/activities/);
});

test('guest edits lock checkout promotions and quote lost eligibility before submission', async () => {
  const { manage } = await import('../guest-checkout/manage.ts');
  const { reviewRequest } = await import('../_shared/demo/requests.ts');
  const date = '2090-01-05';
  const run = (request, data) => checkout(command.parse(request), data, date, Date.parse(date));
  const arrival = '2090-01-10';
  const departure = '2090-01-12';
  const promotion = { code:'COVE', percent:true, amount:10, enabled:true, rooms:[], limit:10,
    from:date, to:arrival, first:arrival, last:'2090-01-15', minimum:0, nights:2 };
  const catalog = { included:{}, fee:0, addons:[], promotions:[promotion, {...promotion,code:'OTHER'}] };
  const data = { ...state, policy:{start:840,end:720,cleaning:0,catalog} };
  const input = {arrival,departure,partySize:2,quantities:{[slug]:1},selection:{code:'COVE'}};
  const { result: price, error } = manage({action:'price',input},data,date);
  assert.equal(error,undefined);
  assert.equal(price.total,900000);
  const held = await run({...hold,arrival,departure,selection:input.selection,total:price.total,deposit:price.deposit},data);
  const paid = await run({...pay,amount:price.deposit},{...data,reservations:held.changes.reservations});
  const [booking] = paid.changes.reservations;
  const request = (action, proposal, extra = {}, reservation = booking) =>
    manage({action,input:proposal,...extra},{...data,reservations:[reservation]},date,booking.reference);

  for (const action of ['preview','submit']) {
    for (const code of ['', 'OTHER', undefined])
      assert.match(request(action,{...input,selection:{code}}).error,/cannot be changed/);
    assert.match(request(action,input,{}, {...booking,selection:{}}).error,/cannot be changed/);
  }
  const longer = request('preview',{...input,departure:'2090-01-13'}).result;
  assert.equal(longer.total,1350000);
  assert.equal(longer.selection.code,'COVE');
  const shorter = {...input,departure:'2090-01-11'};
  const quote = request('preview',shorter).result;
  assert.equal(quote.total,500000);
  assert.equal(quote.selection.code,'');
  const change = {id:crypto.randomUUID(),quote,reason:'Shorter stay',accepted:true};
  const submitted = request('submit',shorter,change);
  const [pending] = submitted.changes.reservations;
  assert.equal(pending.selection.code,'COVE');
  let draft;
  const review = reviewRequest({...data,reservations:[pending],startDate:date,actor:'Staff',
    updateReservation:(_, next)=>{draft=next;}}, {id:change.id,requestType:'modify',decision:'approve',
    reference:booking.reference,reason:''},true);
  assert.equal(review.decision.status,'approved');
  assert.equal(draft.selection.code,'');
});

test('same-day searches, quotes and holds use the same published visit schedule and price', async () => {
  const { guestAvailability, searchDates } = await import('../guest-availability/catalog.ts');
  const { manage, management } = await import('../guest-checkout/manage.ts');
  const day = '2090-01-12';
  const now = Date.parse('2090-01-11');
  const run = (request, snapshot) => checkout(command.parse(request), snapshot, day, now);
  const dates = { arrival: day, departure: day };
  const rates = [
    { kind: 'overnight', start: 840, end: 720, price: 500000 },
    { kind: 'day', start: 480, end: 1020, price: 200000 },
    { kind: 'fixed', hours: 4, price: 120000 },
    { kind: 'hourly', hours: 2, price: 30000 },
  ];
  const data = { ...state, rooms: [{ ...room, minimumNights: 3, rates }] };
  const query = searchDates(new URLSearchParams(dates), day);
  const search = (snapshot, params = query, at = now) => guestAvailability(snapshot, params, 'https://local.test', at).options;
  assert.deepEqual(search(state), []);
  assert.deepEqual(search(data).map(o => [o.visit.kind, o.start, o.end, o.stayPrice]), [
    ['day', 480, 1020, 200000],
  ]);
  for (const option of search(data)) {
    const { visit, nightly, start, end, stayPrice: total } = option;
    const input = { ...dates, visit, partySize: 2, selection: {}, quantities: { [slug]: 1 } };
    const price = manage(management.parse({ action: 'price', input }), data, day).result;
    assert.equal(price.total, total);
    assert.equal(option.prices[0].price, total);
    const request = { ...hold, ...dates, visit, total, deposit: price.deposit, lines: [{ id: slug, quantity: 1, nightly, start, end }] };
    for (const expectedArrivalMinutes of [479,1020]) assert.ok((await run({...request,expectedArrivalMinutes},data)).error);
    const held = await run({...request,expectedArrivalMinutes:600}, data);
    assert.equal(held.changes.reservations[0].expectedArrivalMinutes,600);
    const pending = { ...data, reservations: held.changes.reservations };
    assert.deepEqual(pending.reservations[0].schedule, visit);
    assert.ok(search(pending).every(o => !o.available));
    assert.ok((await run({ ...request, token: crypto.randomUUID() }, pending)).error);
    assert.ok((await run({ ...request, visit: undefined }, data)).error);
    assert.ok((await run({ ...request, visit: { ...visit, end: end + 1 }, lines: [{ ...request.lines[0], end: end + 1 }] }, data)).error);
    assert.equal((await run({ ...pay, amount: price.deposit }, pending)).result.status, 'confirmed');
    const started = Date.parse(day + 'T00:00:00+08:00') + start * 60000;
    assert.equal(search(data, query, started).find(o => o.visit.kind === visit.kind).available, 0);
    assert.ok((await checkout(request, data, day, started)).error);
  }
  assert.equal(searchDates(new URLSearchParams({ ...dates, start: '615', end: '765' }), day),undefined);
  const visit = {kind:'day',start:615,end:765};
  const input = {...dates, visit, partySize:2, selection:{}, quantities:{[slug]:1}};
  assert.ok(manage(management.parse({action:'price',input}),data,day).error);
  const request = {...hold,...dates,visit,total:200000,deposit:100000,lines:[{id:slug,quantity:1,nightly:200000,start:615,end:765}]};
  assert.ok((await run(request,data)).error);
  const previous = {...data,rooms:[{...room,rates:[{...visit,price:200000}]}]};
  const legacy = (await run(request,previous)).changes.reservations[0];
  const confirmed = (await run({...pay,amount:100000},{...data,reservations:[legacy]})).changes.reservations[0];
  assert.deepEqual(confirmed.schedule,visit);
  const booked = {...data,reservations:[confirmed]};
  const arrival = minutes => manage(management.parse({action:'arrival',token,minutes,date:day}),booked,day,confirmed.reference);
  assert.ok(manage(management.parse({action:'arrival',token,minutes:630,date:day}),booked,day).error);
  assert.ok(arrival(765).error);
  assert.ok(arrival(614).error);
  assert.equal(arrival(615).result.expectedArrivalMinutes,615);
  assert.equal(arrival(630).changes.reservations[0].requests,undefined);
  assert.deepEqual(arrival(630).changes.reservations[0].schedule,visit);
  assert.equal(arrival(630).result.expectedArrivalMinutes,630);
  assert.equal(arrival(630).result.total,200000);
  const move = { ...input, arrival:'2090-01-14', departure:'2090-01-14', visit:undefined };
  const changed = manage(management.parse({action:'preview',token,input:move,explain:true}),booked,day,confirmed.reference);
  assert.deepEqual([changed.result.start, changed.result.end, changed.result.immediate],[480,1020,false]);
  assert.deepEqual(confirmed.schedule,visit);
  for (const kind of ['fixed', 'hourly']) {
    const visit = { kind, start: 600, end: 840 };
    const input = { ...dates, visit, partySize: 2, selection: {}, quantities: { [slug]: 1 } };
    assert.ok(manage(management.parse({ action: 'price', input }), data, day).error);
  }
});

test('guest increases require a fresh matching booking, available capacity and a covered deposit', async () => {
  const { manage, management } = await import('../guest-checkout/manage.ts');
  const { summary } = await import('../_shared/demo/requests.ts');
  const arrival = '2090-01-10', departure = '2090-01-12';
  const date = '2090-01-05';
  const run = (body, data = state) => checkout(command.parse(body), data, date, Date.parse(date));
  const held = await run({...hold, arrival, departure, partySize:1});
  const [booking] = (await run(pay, saved(held))).changes.reservations;
  const input = {arrival, departure, partySize:2, quantities:{[slug]:1}, selection:{}};
  const call = (body, r = booking) => manage(management.parse({token, explain:true, ...body}),
    {...state, reservations:[r]}, date, booking.reference);
  const preview = call({action:'preview', input}).result;
  const {immediate, reviewReason, ...quote} = preview;
  assert.equal(immediate, true, reviewReason);
  const submit = {action:'submit', input, quote, id:crypto.randomUUID(), reason:'', accepted:true,
    applyFrom:summary(booking, pay.amount)};
  const result = call(submit);
  const [updated] = result.changes.reservations;
  assert.equal(updated.partySize, 2);
  assert.equal(updated.requests[0].status, 'approved');
  assert.deepEqual(updated.units, booking.units);
  assert.deepEqual(updated.deposits, booking.deposits);
  assert.match(result.changes.communications[0].body, /automatically/);
  assert.equal(call(submit, updated).changes, undefined);
  assert.ok(call({...submit, applyFrom:{}}).error);
  assert.ok(call({...submit, quote:{...quote,total:1}}).error);
  assert.ok(call({action:'preview',input:{...input,partySize:3}}).error);
  assert.ok(call(submit, {...booking, requests:[{status:'pending'}]}).error);
  assert.ok(!call({action:'preview',input}, {...booking,deposits:[]}).result.immediate);
  const move = {...input, arrival:'2090-01-11', departure:'2090-01-13'};
  const moved = call({action:'preview',input:move}).result;
  const {immediate: canMove, reviewReason: moveReason, ...moveQuote} = moved;
  assert.equal(canMove, true, moveReason);
  const rescheduled = call({...submit,input:move,quote:moveQuote});
  assert.equal(rescheduled.result.arrival, move.arrival);
  assert.notEqual(rescheduled.changes.reservations[0].units[0].assignment.from, booking.units[0].assignment.from);
  const manual = call({...submit,input:move,quote:moveQuote,reason:'Please check',applyFrom:undefined});
  assert.equal(manual.result.requests[0].status, 'pending');
  assert.equal(manual.result.arrival, arrival);
});

test('Manage Booking adds, removes and swaps physical rooms together with dates, guests and extras', async (t) => {
  const { manage, management } = await import('../guest-checkout/manage.ts');
  const { summary } = await import('../_shared/demo/requests.ts');
  const { amountReceived, begins, ends } = await import('../_shared/demo/preview-data.ts');
  const [otherId, otherSlug] = [...guestCatalog][1];
  const rooms = [
    {...room, capacity:2, physical:[...room.physical,{id:'room102',name:'Room 102'}]},
    {...room, id:otherId, name:'Villa', physical:[{id:'villa',name:'Villa'}]},
  ];
  const addon = {id:crypto.randomUUID(),name:'Breakfast',description:'',amount:10000,
    basis:'booking',enabled:true,rooms:[],limit:2};
  const data = {rooms, reservations:[], policy:{start:840,end:720,cleaning:0,
    catalog:{addons:[addon],fee:0,included:{},promotions:[]}}};
  const day = '2090-01-05', arrival = '2090-01-10', departure = '2090-01-12';
  const run = (body, snapshot) => checkout(command.parse(body), snapshot, day, Date.parse(day));
  const held = await run({...hold,arrival,departure},data);
  const [paid] = (await run({...pay,plan:'full',amount:hold.total},{...data,...held.changes})).changes.reservations;
  const original = {arrival,departure,partySize:2,quantities:{[slug]:1},selection:{}};
  const call = (r, body, others = []) => manage(management.parse({token,...body}),
    {...data,reservations:[r,...others]},day,r.reference);
  const preview = (r,input) => call(r,{action:'preview',input,explain:true});
  function apply(r,input,others) {
    const {immediate,reviewReason,payable,...quote} = preview(r,input).result;
    const result = call(r,{action:'submit',input,quote,reason:'',accepted:true,id:crypto.randomUUID(),
      applyFrom:summary(r,amountReceived(r))},others);
    if (!immediate || others) {
      assert.ok(result.error);
      assert.equal(result.changes,undefined);
      return payable ? 'deposit payment' : reviewReason;
    }
    assert.equal(result.error,undefined);
    const [saved] = result.changes.reservations;
    assert.equal(saved.requests[0].status,'approved');
    assert.deepEqual(saved.deposits,r.deposits);
    assert.equal(saved.total,quote.total);
    for (const line of saved.units) {
      assert.ok(line.lineId);
      assert.equal(line.assignment.from,begins(saved));
      assert.equal(line.assignment.until,ends(saved));
    }
    return saved;
  }
  const two = {...original,quantities:{[slug]:2}};
  const added = apply(paid,two);
  assert.equal(added.units.length,2);
  assert.equal(new Set(added.units.map(u=>u.lineId)).size,2);
  assert.equal(new Set(added.units.map(u=>u.assignment.unitId)).size,2);
  assert.equal(added.units[0].lineId,paid.units[0].lineId);
  assert.deepEqual(apply(added,original).units,paid.units);
  assert.ok(preview(added,{...original,quantities:{}}).error);
  assert.match(preview(added,{...original,partySize:3}).error,/accommodate/);
  assert.ok(preview(paid,{...original,quantities:{[slug]:3}}).error);
  const swap = {...original,quantities:{[otherSlug]:1}};
  const villa = apply(paid,swap);
  assert.equal(villa.units[0].assignment.unitId,'villa');
  apply(paid,swap,[{...villa,reference:'OTHER'}]); // sold after preview
  const mixed = apply(paid,{...two,quantities:{[slug]:1,[otherSlug]:1},partySize:4});
  assert.equal(mixed.units.length,2);
  assert.equal(apply(mixed,swap).units[0].lineId,mixed.units[1].lineId);
  const combined = apply(paid,{...swap,arrival:'2090-01-11',departure:'2090-01-14',
    partySize:1,selection:{extras:{[addon.id]:1}}});
  assert.equal(combined.partySize,1);
  assert.equal(combined.total,1510000);
  assert.equal(apply(combined,original).total,paid.total);
  assert.match(apply(paid,{...original,departure:'2090-01-11'}),/excess payment/);
  const partial = {...paid,deposits:[{...paid.deposits[0],amount:paid.deposit}]};
  assert.match(apply(partial,two),/deposit/);
  assert.equal(apply(partial,{...original,departure:'2090-01-11'}).total,500000);
  const locked = {...paid,units:paid.units.map(u=>({...u,assignment:{...u.assignment,locked:true}}))};
  assert.match(apply(locked,swap),/assigned room/);
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2090-01-08T14:00:00+08:00')});
  assert.match(apply(paid,swap),/cancellation window/);
  assert.match(apply(paid,{...original,arrival:'2090-01-12',departure:'2090-01-14'}),/cancellation window/);
});

test('same-day overnight checkout never offers payment past Manila midnight', async () => {
  const midnight = Date.parse(date+'T00:00:00+08:00') + 86400000;
  const result = await checkout(hold,state,date,midnight-60000);
  assert.equal(Date.parse(result.result.holdUntil),midnight);
  assert.equal((await checkout({action:'status',token},saved(result),date,midnight)).result.status,'expired');
});

test('mixed checkout holds both schedules atomically and credits each reference exactly once', async () => {
  const visit = {kind:'day',start:480,end:1020};
  const rates = [{kind:'overnight',start:840,end:720,price:500000},{...visit,price:200000}];
  const single = {...room, rates};
  const data = {...state,rooms:[{...single,capacity:2,physical:[...single.physical,{id:'room102',name:'102'}]}]};
  const dayVisit = {arrival:date,departure:date,visit,partySize:1,expectedArrivalMinutes:600,
    total:200000,deposit:100000,lines:[{id:slug,quantity:1,nightly:200000,start:480,end:1020}]};
  const both = {...hold,dayVisit};
  const cutoff = Date.parse(date+'T08:00:00+08:00');
  const lastMinute = await checkout(both,data,date,cutoff-30000);
  assert.deepEqual(lastMinute.changes.reservations.map(r => Date.parse(r.holdUntil)),[cutoff,cutoff]);
  assert.ok((await checkout(both,data,date,cutoff)).error);
  for (const invalid of [{total:1},{partySize:3},{expectedArrivalMinutes:1050},{visit:undefined}]) {
    const rejected = await run({...both,dayVisit:{...dayVisit,...invalid}},data);
    assert.ok(rejected.error);
    assert.equal(rejected.changes,undefined);
  }
  const clash = await run(both,{...state,rooms:[single]});
  assert.ok(clash.error);
  assert.equal(clash.changes, undefined);
  const held = await run(both,data);
  const pending = {...data,reservations:held.changes.reservations};
  const [night,day] = pending.reservations;
  assert.equal(held.changes.guests.length,1);
  assert.equal(night.guestId,day.guestId);
  assert.equal(night.companionReference,day.reference);
  assert.equal(day.companionReference,night.reference);
  assert.notEqual(day.units[0].assignment.unitId,night.units[0].assignment.unitId);
  assert.equal(held.result.total,1200000);
  assert.equal(held.result.deposit,600000);
  assert.equal(held.result.visitReference,day.reference);
  assert.deepEqual(await run(both,pending),{result:held.result});
  assert.ok((await run(hold,pending)).error);
  assert.ok((await run(pay,pending)).error);
  assert.ok((await run({...pay,amount:600000,outcome:'declined'},pending)).error);
  for (const plan of ['deposit','full']) {
    const payment = {...pay,plan,amount:plan==='deposit'?600000:1200000};
    const paid = await run(payment,pending);
    assert.equal(paid.result.paid,payment.amount);
    assert.equal(paid.changes.communications.length,2);
    assert.deepEqual(paid.changes.reservations.map(r=>r.deposits[0].amount),
      plan==='deposit'?[500000,100000]:[1000000,200000]);
    assert.deepEqual(await run(payment,saved(paid)),{result:paid.result});
  }
  const cancelled = await run({action:'cancel',token},pending);
  assert.ok(cancelled.changes.reservations.every(r=>r.status==='cancelled'));
  const expired = await run({action:'status',token},pending,600001);
  assert.ok(expired.changes.reservations.every(r=>r.status==='expired'));
  assert.ok((await run(pay,saved(expired))).error);
  assert.equal((await run({...pay,amount:600000,outcome:'declined'},saved(expired))).changes,undefined);
  const full = {...pay,plan:'full',amount:1200000};
  const review = await run(full,saved(expired),600002);
  assert.equal(review.result.paymentReview.amount,full.amount);
  assert.equal(review.result.visitReference,day.reference);
  assert.equal(review.changes.communications.length,0);
  assert.equal(review.changes.notifications.length,1);
  assert.equal(review.changes.reservations.flatMap(r=>r.requests??[]).length,1);
  assert.ok(review.changes.reservations.every(r=>r.status==='expired' && !r.deposits.length));
  assert.deepEqual(await run(full,saved(review)),{result:review.result});
});

test('front desk holds an occupied extension until its full increase is verified', async t => {
  const { allowed } = await import('./actions.ts');
  const { staffSnapshot } = await import('../_shared/demo/snapshot.ts');
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2027-01-10T15:00:00+08:00')});
  const [paid] = (await run(pay,saved(await run(hold)))).changes.reservations;
  const r = {...paid,checkedInAt:new Date().toISOString()};
  const store = createWorkspace(date,'Desk',false);
  store.setState({...state,reservations:[r]});
  const {reference} = r;
  const arrival = r.departure, departure = '2027-01-13';
  const draft = {guest:r.guest,arrival:date,departure,partySize:2,schedule:r.schedule,quantities:{[id]:1}};
  const edit = {kind:'edit',reference,draft};
  const current = () => store.getState().reservations[0];
  const start = () => {
    assert.equal(applyChange(store,edit).error,undefined);
    assert.equal(current().departure,arrival);
    assert.deepEqual(current().deposits,r.deposits);
    const [q] = current().requests;
    assert.equal(q.payment.amount,500000);
    assert.equal(availableUnits(room,{arrival,departure},[current()]),0);
    const limited=staffSnapshot(store.getState(),1,['calendar.view']);
    assert.equal(availableUnits(room,{arrival,departure},limited.reservations),0);
    assert.equal(limited.reservations[0].requests,undefined);
    return {kind:'review',requestType:'modify',reference,id:q.id,decision:'collect',reason:'',receipt:'EXT-01'};
  };
  const first=start();
  assert.equal(allowed(first,'reservations_staff',['reservations.view','reservations.edit']),false);
  assert.ok(applyChange(store,edit).error);
  assert.equal(applyChange(store,{...first,decision:'release'}).error,undefined);
  assert.equal(availableUnits(room,{arrival,departure},[current()]),1);
  const second=start();
  t.mock.timers.tick(600001);
  assert.ok(applyChange(store,second).error);
  assert.equal(availableUnits(room,{arrival,departure},[current()]),1);
  store.getState().expireHolds();
  assert.equal(current().requests[0].status,'expired');
  const final=start();
  assert.ok(applyChange(store,{...final,receipt:r.deposits[0].paymentReference}).error);
  assert.equal(applyChange(store,final).error,undefined);
  assert.equal(current().departure,departure);
  assert.equal(current().deposits[0].paymentReference,'EXT-01');
  assert.equal(current().deposits[0].amount,500000);
  assert.ok(applyChange(store,final).error);
  assert.equal(current().deposits.length,2);
});
