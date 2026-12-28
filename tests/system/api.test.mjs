import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today } from '@internationalized/date';
import { addDays } from '../../supabase/functions/_shared/demo/preview-data.ts';
import { guestCatalog } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { systemFixture } from './fixture.mjs';

const json = {'Content-Type':'application/json'};
const staff = {...json,Authorization:'Bearer qa-session'};
const demo = {...json,'X-Demo-Key':'test-checkout'};

async function request(url,status,body,headers=staff) {
  const response = await fetch(url, body === undefined ? {} : {
    method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body),
  });
  assert.equal(response.status,status,url);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(response.headers.get('content-type'),/^application\/json/);
  const data = await response.json();
  if (status >= 400) assert.deepEqual(Object.keys(data),['error']);
  return data;
}

test('staff HTTP contract and persistence after denied commands', async t=>{
  const {origin,snapshot,pool,property,user} = await systemFixture(t);
  const url = origin+'/functions/v1/operations-demo';
  const load = {kind:'load'};
  await t.test('method, missing and expired sessions, malformed JSON and unknown command',async()=>{
    await request(url,405);
    await request(url,401,load,json);
    await request(url,401,load,{...json,Authorization:'Bearer expired'});
    await request(url,400,'{');
    await request(url,400,{version:1,change:{kind:'unknown'}});
    assert.equal(await snapshot(),null);
  });
  const {snapshot:initial} = await request(url,200,load);
  const before = await snapshot();
  const version = initial.version;
  await t.test('staff cannot set policy or submit fractional centavos',async()=>{
    await request(url,403,{version,change:{kind:'policy',policy:{start:840,end:720,cleaning:90}}});
    await request(url,400,{version,change:{kind:'payment',reference:'SAMPLE-001',
      payment:{amount:1.5,reference:'invalid'}}});
    assert.deepEqual(await snapshot(),before);
  });
  await t.test('revocation takes effect for the same session on reads and writes',async()=>{
    await pool.query('update staff_memberships set is_active=false where property_id=$1 and user_id=$2',[property,user]);
    await request(url,403,load);
    await request(url,403,{version,change:{kind:'cancel',reference:'SAMPLE-001'}});
    assert.deepEqual(await snapshot(),before);
  });
});

test('guest HTTP checkout and Operations share the last unit', async t=>{
  const {origin,pool,property,admin,snapshot,loseNextSaveResponse} = await systemFixture(t);
  const [[id,slug]] = guestCatalog;
  const rooms = [{id,name:'Suite',capacity:1,physical:[{id:'101',name:'101'}],occupancy:2,nightlyPrice:400000}];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)",[property,admin,{rooms}]);
  const arrival = addDays(today('Asia/Manila').toString(),10);
  const departure = addDays(arrival,1);
  const availability = origin+'/functions/v1/guest-availability';
  const checkout = origin+'/functions/v1/guest-checkout';
  const available = async () => (await request(availability+'?'+new URLSearchParams({arrival,departure}),200)).options[0].available;
  const token=crypto.randomUUID();
  const hold={action:'hold',token,accepted:true,arrival,departure,partySize:2,
    guest:{name:'Demo Guest',email:'guest@example.test',phone:'09171234567'},
    lines:[{id:slug,quantity:1,nightly:400000,start:840,end:720}],total:400000,deposit:200000};
  const pay={action:'pay',token,amount:200000,currency:'PHP',plan:'deposit',outcome:'success'};
  const post=(body,status=200)=>request(checkout,status,body,demo);
  await t.test('bad dates, missing key, invalid currency and stale price leave inventory untouched',async()=>{
    await request(availability+'?arrival=invalid',400);
    await request(checkout,403,hold,json);
    await post({...pay,currency:'USD'},400);
    await post({...hold,total:1},409);
    assert.equal(await available(),1);
    assert.equal((await snapshot()).guests.length,0);
  });
  const receipt=await post(hold);
  await t.test('same token retries once, second guest denied, cancellation restores availability',async()=>{
    assert.deepEqual(await post(hold),receipt);
    assert.equal(await available(),0);
    await post({...hold,token:crypto.randomUUID()},409);
    assert.equal((await post({action:'cancel',token})).status,'cancelled');
    assert.equal((await post(pay)).paid,0);
    assert.equal(await available(),1);
  });
  await t.test('late checkout goes to one admin review after the last room is resold',async()=>{
    const dates={arrival:addDays(arrival,6),departure:addDays(departure,6)};
    const a=crypto.randomUUID(), b=crypto.randomUUID();
    const {reference}=await post({...hold,...dates,token:a});
    await pool.query("update operations_demo.reservations set record=jsonb_set(record,'{holdUntil}',to_jsonb(now()-interval '1 second')) where property_id=$1 and reference=$2",[property,reference]);
    const rival=await post({...hold,...dates,token:b});
    const confirmed=await post({...pay,token:b});
    assert.equal(confirmed.status,'confirmed');
    const late={...pay,token:a};
    const [one,two]=await Promise.all([post(late),post(late)]);
    assert.deepEqual(one,two);
    assert.deepEqual(one.paymentReview,{amount:pay.amount,closed:false});
    assert.equal(one.status,'expired');
    assert.equal(one.paid,0);
    assert.deepEqual(await post({action:'status',token:a}),one);
    const data=await snapshot();
    const original=data.reservations.find(r=>r.reference===reference);
    assert.equal(original.requests.length,1);
    assert.equal(original.requests[0].status,'payment_review');
    assert.equal(original.deposits.length,0);
    assert.equal(data.communications.filter(c=>c.reference===reference).length,0);
    assert.equal(data.reservations.find(r=>r.reference===rival.reference).deposits.length,1);
    const change={kind:'review',reference,id:original.requests[0].id,requestType:'checkout',
      decision:'resolve',reason:'Verified and refunded separately.'};
    const url=origin+'/functions/v1/operations-demo';
    await request(url,403,{version:data.version,change},staff);
    await request(url,200,{version:data.version,change},{...json,Authorization:'Bearer qa-admin'});
    const closed=await snapshot();
    assert.equal(closed.reservations.find(r=>r.reference===reference).requests[0].status,'closed');
    assert.equal((await post(late)).paymentReview.closed,true);
    assert.deepEqual(await post({action:'status',token:b}),confirmed);
    await post({...hold,...dates,token:crypto.randomUUID()},409);
    assert.deepEqual(await snapshot(),closed);
  });
  await t.test('decline, wrong amount and concurrent retries credit once and appear in staff portal',async()=>{
    const token=crypto.randomUUID();
    const pending=await post({...hold,token});
    await post({...pay,token,outcome:'declined'},409);
    await post({...pay,token,amount:1},409);
    assert.equal((await post({action:'status',token})).paid,0);
    const replies=await Promise.all(Array.from({length:5},()=>post({...pay,token})));
    for (const reply of replies) assert.deepEqual(reply,{reference:pending.reference,status:'confirmed',
      total:400000,deposit:200000,paid:200000});
    const {snapshot:state}=await request(origin+'/functions/v1/operations-demo',200,{kind:'load'});
    const saved=state.reservations.find(r=>r.reference===pending.reference);
    assert.equal(saved.status,'confirmed');
    assert.equal(saved.deposits.length,1);
    assert.equal((await snapshot()).communications.filter(c=>c.reference===saved.reference).length,1);
    assert.equal(await available(),0);
  });
  await t.test('lost payment response returns 503 and retry recovers the committed receipt',async()=>{
    const token=crypto.randomUUID();
    const pending=await post({...hold,token,arrival:addDays(arrival,3),departure:addDays(departure,3)});
    loseNextSaveResponse();
    await post({...pay,token},503);
    const committed=await snapshot();
    const saved=committed.reservations.find(r=>r.reference===pending.reference);
    assert.equal(saved.status,'confirmed');
    assert.equal(saved.deposits.length,1);
    assert.equal(committed.communications.filter(c=>c.reference===saved.reference).length,1);
    const recovered=await post({...pay,token});
    assert.equal(recovered.reference,pending.reference);
    assert.equal(recovered.paid,200000);
    assert.deepEqual(await snapshot(),committed);
  });
});

test('admin pricing reaches website search, checkout and persisted booking terms', async t => {
  const { origin, pool, property, admin, snapshot } = await systemFixture(t);
  const [[id, slug]] = guestCatalog;
  const rooms = [{ id, name:'Suite', capacity:1, physical:[{id:'101',name:'101'}], occupancy:2, nightlyPrice:400000 }];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)", [property, admin, { rooms }]);
  const arrival = addDays(today('Asia/Manila').toString(), 10);
  const departure = addDays(arrival, 2);
  const policy = { start:840, end:720, cleaning:0,
    terms:{ version:1, depositPercent:25, minAdvance:1, maxAdvance:90, maxNights:5, cutoffHours:72 },
    rules:[{ name:'Holiday', enabled:true, scope:'date', date:arrival, rooms:[id], kinds:['overnight'], percent:20 }] };
  const url = origin + '/functions/v1/';
  const change = { kind:'policy', policy };
  const result = await request(url+'operations-demo', 200, {version:(await snapshot()).version, change},
    {...json, Authorization:'Bearer qa-admin'});
  assert.equal(result.snapshot.policy.terms.version, 2);
  const catalog = await request(url+'guest-availability?'+new URLSearchParams({arrival, departure}), 200);
  assert.equal(catalog.options[0].stayPrice, 880000);
  assert.equal(catalog.depositPercent, 25);
  const hold = { action:'hold', token:crypto.randomUUID(), accepted:true, arrival, departure, partySize:2,
    guest:{ name:'Demo Guest', email:'guest@example.test', phone:'09171234567' },
    lines:[{id:slug,quantity:1,nightly:400000,start:840,end:720}], total:880000, deposit:220000 };
  await request(url+'guest-checkout', 409, {...hold, version:1}, demo);
  await request(url+'guest-checkout', 200, {...hold, version:catalog.version}, demo);
  const [saved] = (await snapshot()).reservations;
  assert.deepEqual(saved.charges.map(item => item.price), [480000,400000]);
  assert.deepEqual(saved.terms, {...policy.terms, version:2});
});

test('website guest link, request review, revised acceptance, cancellation and private reports', async t=>{
  const {origin,pool,property,admin,snapshot}=await systemFixture(t);
  const [[id,slug]]=guestCatalog;
  const rooms=[{id,name:'Loft',capacity:2,physical:[{id:'101',name:'101'},{id:'102',name:'102'}],occupancy:4,nightlyPrice:400000}];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)",[property,admin,{rooms}]);
  const date=today('Asia/Manila').toString();
  const arrival=addDays(date,1),departure=addDays(date,2);
  const url=origin+'/functions/v1/';
  const guest=(data,status=200)=>request(url+'guest-checkout',status,data,demo);
  const manager={...json,Authorization:'Bearer qa-admin'};
  const change=async (data,headers=manager)=>request(url+'operations-demo',200,{version:(await snapshot()).version,change:data},headers);
  const addon=crypto.randomUUID();
  const catalog={included:{[id]:2},fee:30000,addons:[{id:addon,name:'Breakfast',description:'Morning',basis:'person-night',
    amount:10000,enabled:true,rooms:[],limit:1}],promotions:[{code:'COVE',percent:true,amount:10,enabled:true,
    from:date,to:arrival,first:date,last:addDays(date,10),rooms:[],limit:1,minimum:0,nights:1}]};
  const policy={start:840,end:720,cleaning:0,catalog};
  assert.ok((await change({kind:'policy',policy})).snapshot);
  const input={arrival,departure,partySize:3,quantities:{[slug]:1},selection:{extras:{[addon]:1},code:'COVE'}};
  const price=await guest({action:'price',input});
  assert.equal(price.total,420000);
  const token=crypto.randomUUID(),email='only@example.test';
  const hold={action:'hold',token,accepted:true,arrival,departure,partySize:3,guest:{name:'Private Guest',email,phone:'09171234567'},
    version:price.version,lines:[{id:slug,quantity:1,nightly:400000,start:840,end:720}],selection:input.selection,total:420000,deposit:210000};
  const {reference}=await guest(hold);
  await guest({...hold,token:crypto.randomUUID()},409);
  await guest({action:'pay',token,plan:'deposit',amount:210000,currency:'PHP',outcome:'success'});
  const lookup={action:'lookup',reference,email};
  assert.deepEqual(await guest({...lookup,email:'other@example.test'}),await guest(lookup));
  const {digest}=await import('../../supabase/functions/guest-checkout/manage.ts');
  const link=crypto.randomUUID();
  const issue=async(ref,d)=> (await pool.query("select demo_guest_access($1,'issue',$2,$3,$4) as ref",[property,d,ref,email])).rows[0].ref;
  assert.equal(await issue(reference,await digest(link)),reference);
  assert.equal(await issue(reference,await digest(crypto.randomUUID())),null);
  const {session}=await guest({action:'redeem',token:link});
  await guest({action:'redeem',token:link},409);
  const run=(action,extra={},status=200)=>guest({action,token:session,...extra},status);
  const view=await run('view');
  assert.equal(view.reference,reference);
  assert.doesNotMatch(JSON.stringify(view),/Private Guest|only@example|09171234567|assignment|paymentReference/);
  const revised={...input,departure:addDays(departure,1)};
  const quote=await run('preview',{input:revised});
  assert.equal(quote.total,840000);
  const submit={id:crypto.randomUUID(),reason:'One more night',input:revised,accepted:true,quote};
  await run('submit',submit);
  await run('submit',submit);
  await run('submit',{...submit,id:crypto.randomUUID()},409);
  const pending=await snapshot();
  assert.equal(pending.reservations[0].departure,departure);
  assert.equal(pending.reservations[0].requests.length,1);
  await change({kind:'policy',policy:{...policy,catalog:{...catalog,fee:40000}}});
  const review={kind:'review',id:submit.id,requestType:'modify',decision:'approve',reason:'',reference};
  const first=await change(review,staff);
  assert.equal(first.snapshot.reservations[0].requests[0].status,'reconfirm');
  await run('accept',{id:submit.id,quote},409);
  await run('accept',{id:submit.id,quote:first.snapshot.reservations[0].requests[0].proposed});
  const version=(await snapshot()).version;
  const responses=await Promise.all([1,2].map(()=>request(url+'operations-demo',200,{version,change:review})));
  assert.equal(responses.filter(v=>v.snapshot).length,1);
  const waiting = await run('view');
  assert.equal(waiting.departure,departure);
  assert.equal(waiting.requests[0].status,'awaiting_payment');
  const start = {id:submit.id,quote:waiting.requests[0].proposed};
  const holding = await run('start-change',start);
  const payment = holding.requests[0].payment;
  assert.equal(holding.departure, departure);
  assert.equal(payment.amount,220000);
  assert.doesNotMatch(JSON.stringify(holding),/assignment|paymentReference|held":/);
  assert.equal((await run('start-change',start)).requests[0].payment.id,payment.id);
  const settle = {id:submit.id,payment:payment.id,amount:payment.amount,currency:'PHP',outcome:'success'};
  await run('pay-change',{...settle,amount:1},409);
  await run('pay-change',{...settle,outcome:'declined'},409);
  assert.match((await change({kind:'cancel',reference,reason:'Guest request'})).error,/paying/);
  await Promise.all([run('pay-change',settle),run('pay-change',settle)]);
  const updated=await run('view');
  assert.equal(updated.departure,revised.departure);
  assert.equal(updated.status,'confirmed');
  assert.equal(updated.deposit,430000);
  assert.equal(updated.paid,430000);
  const report={from:date,to:addDays(date,4),source:'',status:'',room:''};
  await request(url+'operations-demo',403,{report});
  const data=await request(url+'operations-demo',200,{report},manager);
  assert.equal(data.metrics['Occupied nights'],2);
  assert.equal(data.metrics['Booked PHP'],'8600.00');
  assert.doesNotMatch(JSON.stringify(data),/Private Guest|only@example|09171234567/);
  const {reference:_,status,editable,late,requests,spaces,addons,refunded,...original}=updated;
  const cancel={id:crypto.randomUUID(),reason:'Plans changed',accepted:true,quote:original};
  await run('submit',cancel);
  await run('withdraw',{id:cancel.id});
  const next={...cancel,id:crypto.randomUUID()};
  await run('submit',next);
  const approve={...review,id:next.id,requestType:'cancel'};
  assert.match((await change(approve,staff)).error,/Admin/);
  assert.equal((await change(approve)).snapshot.reservations[0].status,'cancelled');
  assert.equal((await run('view')).editable,false);
  await guest({action:'price',input},409);
  await pool.query("update operations_demo.reservations set record=jsonb_set(record,'{guest,email}',to_jsonb('new@example.test'::text)) where property_id=$1",[property]);
  await run('view',{},409);
});

test('Spaces admin publishes, renames and withdraws an overnight listing without leaking draft data', async t => {
  const {origin, pool, property, user} = await systemFixture(t);
  await pool.query("update staff_memberships set role='resort_admin' where property_id=$1 and user_id=$2", [property, user]);
  const url = origin + '/functions/v1/operations-demo';
  const arrival = addDays(today('Asia/Manila').toString(),10);
  const dates = new URLSearchParams({arrival, departure:addDays(arrival, 1)});
  const list = async () => (await request(origin+'/functions/v1/guest-availability?'+dates,200)).options;
  let {snapshot} = await request(url,200,{kind:'load'});
  const change = {kind:'room', name:'Test hideaway', category:'room', capacity:1, occupancy:3, nightlyPrice:300000,
    website:{published:false, description:'By the water', heading:'Private terrace', story:'A shaded table.',
      features:['Hammock'], captions:{}}};
  async function save() {
    ({snapshot} = await request(url,200,{unitRequest:{version:snapshot.version,change}}));
  }
  await save();
  assert.doesNotMatch(JSON.stringify(await list()), /Test hideaway|By the water/);
  const saved = snapshot.rooms.find(r => r.name === change.name);
  change.id = saved.id;
  change.rates = saved.rates;
  change.website.published = true;
  await save();
  const published = (await list()).find(r => r.name === change.name);
  assert.equal(published.listing.description,change.website.description);
  assert.deepEqual(published.listing.features,['Hammock']);
  assert.equal(published.sleeps,3);
  assert.equal(published.physical,undefined);
  change.name = 'New hideaway';
  change.website.description = 'Views of the garden';
  await save();
  const renamed = (await list()).find(r => r.id === published.id);
  assert.equal(renamed.name,change.name);
  assert.equal(renamed.listing.description,change.website.description);
  change.website.published = false;
  await save();
  assert.ok(!(await list()).some(r => r.id === published.id));
  change.category = 'cottage';
  change.website.published = true;
  const denied = await request(url,200,{unitRequest:{version:snapshot.version,change}});
  assert.match(denied.error,/non-sleeping/);
  change.rates = [{kind:'day',start:480,end:1020,price:250000}];
  await save();
  assert.ok(!(await list()).some(r => r.id === published.id));
  dates.set('departure',arrival);
  const dayRoom = (await list()).find(r => r.id === published.id);
  assert.equal(dayRoom.stayPrice,250000);
  assert.equal(dayRoom.visit.kind,'day');
});

test('extension holds protect the last night and a late receipt cannot reclaim released inventory', async t => {
  const {origin, pool, property, admin, snapshot, loseNextSaveResponse} = await systemFixture(t);
  const [[id, slug]] = guestCatalog;
  const rooms = [{id, name:'Suite', capacity:1, physical:[{id:'101',name:'101'}], occupancy:2, nightlyPrice:400000}];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)",[property,admin,{rooms}]);
  const url = origin+'/functions/v1/';
  const post = (body,status=200) => request(url+'guest-checkout',status,body,demo);
  const arrival = addDays(today('Asia/Manila').toString(),10);
  const departure = addDays(arrival,1), extra = addDays(departure,1);
  const token = crypto.randomUUID(), email='extension@example.test';
  const hold = {action:'hold',token,accepted:true,arrival,departure,partySize:2,
    guest:{name:'Guest',email,phone:'09171234567'},
    lines:[{id:slug,quantity:1,nightly:400000,start:840,end:720}],total:400000,deposit:200000};
  const {reference} = await post(hold);
  await post({action:'pay',token,amount:200000,currency:'PHP',plan:'deposit',outcome:'success'});
  const { digest } = await import('../../supabase/functions/guest-checkout/manage.ts');
  const link = crypto.randomUUID();
  await pool.query("select demo_guest_access($1,'issue',$2,$3,$4)",[property,await digest(link),reference,email]);
  const {session} = await post({action:'redeem',token:link});
  const run = (action,data={},status) => post({action,token:session,...data},status);
  const input = {arrival,departure:extra,partySize:2,quantities:{[slug]:1},selection:{}};
  const {reference:_,status,editable,late,requests,spaces,addons,refunded,expectedArrivalMinutes,...reserveFrom}=await run('view');
  const {payable,immediate,reviewReason,...quote}=await run('preview',{input,explain:true});
  assert.equal(payable,true);
  const submit={id:crypto.randomUUID(),input,quote,reserveFrom,reason:'',accepted:true};
  const competitor={...hold,token:crypto.randomUUID(),arrival:departure,departure:extra};
  const available = async () => (await request(url+'guest-availability?'+new URLSearchParams({
    arrival:departure,departure:extra}),200)).options[0].available;
  assert.equal(await available(),1);
  loseNextSaveResponse();
  await run('submit',submit,503);
  const saved = await run('submit',submit);
  assert.equal(saved.departure,departure);
  const payment = saved.requests[0].payment;
  assert.ok(payment.remainingMs > 0 && payment.remainingMs <= 600000);
  assert.equal(await available(),0);
  await post(competitor,409);
  const otherTab = await run('submit',{...submit,id:crypto.randomUUID()});
  assert.equal(otherTab.requests[0].payment.id,payment.id);
  assert.equal(otherTab.requests[0].payment.until,payment.until);
  const manager={...json,Authorization:'Bearer qa-admin'};
  const staffChange=async change=>request(url+'operations-demo',200,{version:(await snapshot()).version,change},manager);
  const blocked=await staffChange({kind:'block',id,block:{arrival:departure,departure:extra,units:1,
    kind:'maintenance',reason:'Repair',unitIds:['101']}});
  assert.ok(blocked.error);
  await run('withdraw',{id:submit.id});
  assert.equal(await available(),1);
  const contested = {...submit,id:crypto.randomUUID(),action:'submit',token:session};
  const rival = {...competitor,token:crypto.randomUUID()};
  const race = await Promise.all([contested,rival].map(body=>fetch(url+'guest-checkout',{
    method:'POST',headers:demo,body:JSON.stringify(body)
  })));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  if (race[0].ok) await run('withdraw',{id:contested.id});
  else await post({action:'cancel',token:rival.token});
  const next = {...submit,id:crypto.randomUUID()};
  const second = await run('submit',next);
  const attempt = second.requests[0].payment;
  assert.notEqual(attempt.id,payment.id);
  // Move just the stored deadline past the clock, without an expiry worker.
  await pool.query("update operations_demo.reservations set record=jsonb_set(record,'{requests,0,payment,until}',to_jsonb(now()-interval '1 second')) where property_id=$1 and reference=$2",[property,reference]);
  assert.equal((await run('view')).requests[0].status,'expired');
  assert.equal(await available(),1);
  await assert.rejects(pool.query("update operations_demo.reservations set record=jsonb_set(record,'{requests,0,status}',to_jsonb('approved'::text)) where property_id=$1 and reference=$2",[property,reference]),{code:'40001'});
  await post(competitor);
  const latePayment={id:next.id,payment:attempt.id,amount:attempt.amount,currency:'PHP',outcome:'success'};
  const review=await run('pay-change',latePayment);
  assert.equal(review.requests[0].status,'payment_review');
  assert.equal(review.departure,departure);
  assert.equal(review.paid,200000);
  assert.equal(await available(),0);
  const resolve={kind:'review',reference,id:next.id,requestType:'modify',decision:'resolve',reason:'Receipt reconciled separately.'};
  await request(url+'operations-demo',403,{version:(await snapshot()).version,change:resolve},staff);
  assert.ok((await staffChange(resolve)).snapshot);
  assert.equal((await run('pay-change',latePayment)).requests[0].status,'closed');
});
