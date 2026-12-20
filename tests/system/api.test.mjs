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
