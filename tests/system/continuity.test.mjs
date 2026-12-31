import { test } from 'node:test';
import assert from 'node:assert/strict';
import {systemFixture} from './fixture.mjs';

test('continuity permissions, maintenance, private manifest and operation recovery',async t=>{
  const {origin,pool}=await systemFixture(t);
  const base=origin+'/functions/v1/';
  async function post(body,admin=false,status=200){
    const response=await fetch(base+'operations-demo',{method:'POST',headers:{Authorization:'Bearer qa-'+(admin?'admin':'session'),
      'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();
    assert.equal(response.status,status,JSON.stringify(data.error));
    return data;
  }
  const {snapshot}=await post({kind:'load'});
  const cmd=(action,fields={},admin=true,status=200)=>post({continuity:{action,...fields}},admin,status);
  await cmd('health',{},false,403);
  const sheet=await cmd('manifest',{},false);
  assert.ok(sheet.generated);
  assert.doesNotMatch(JSON.stringify(sheet),/email|phone|payment|total|notes|@/i);
  assert.equal((await cmd('health')).events[0].event.action,'manifest');
  const operationId=crypto.randomUUID();
  const legacy=snapshot.reservations.find(x=>x.status==='confirmed'&&!x.checkedInAt&&!x.terms);
  const unitRequest={version:snapshot.version,change:{kind:'cancel',reference:legacy.reference}};
  assert.match((await post(unitRequest)).error,/Resort Admin/);
  const request={operationId,unitRequest};
  const pair=await Promise.all([post(request,true),post(request,true)]);
  assert.ok(pair.some(x=>x.snapshot));
  assert.equal((await post(request,true)).snapshot.version,snapshot.version+1);
  assert.equal((await cmd('lookup',{id:operationId})).result,'saved');
  assert.equal((await cmd('lookup',{id:operationId},false)).result,'absent');
  assert.ok((await post({...request,unitRequest:{...unitRequest,version:999}},true)).error);
  await pool.query("update operations_demo.attempts set started=now()-interval '1 minute'");
  const [entry]= (await cmd('health')).review;
  assert.equal(entry.reference,unitRequest.change.reference);
  await cmd('resolve',{id:entry.id,actor:entry.actor_id,result:entry.result,note:'Checked record'});
  assert.equal((await cmd('health')).review.length,0);
  const window={start:new Date(Date.now()-5000).toISOString(),end:new Date(Date.now()+60000).toISOString()};
  await cmd('schedule',window,false,403);
  await cmd('schedule',window);
  const status=async()=> (await fetch(base+'guest-availability?health=1')).json();
  assert.equal((await status()).paused,true);
  assert.match((await post(unitRequest)).error,/maintenance/);
  const checkout=await fetch(base+'guest-checkout',{method:'POST',headers:{'X-Demo-Key':'test-checkout'},
    body:JSON.stringify({action:'pay',token:crypto.randomUUID(),amount:100,currency:'PHP',plan:'deposit',outcome:'success'})});
  assert.equal(checkout.status,503);
  assert.match((await checkout.json()).error,/maintenance/);
  await cmd('cancel');
  assert.equal((await status()).paused,false);
  const missed=crypto.randomUUID();
  assert.equal((await cmd('reconcile',{id:missed},false)).result,'abandoned');
  assert.ok((await post({operationId:missed,unitRequest})).error);
  const incident={id:crypto.randomUUID(),impact:'Email delayed',state:'Degraded',step:'Checking provider'};
  await cmd('incident',{...incident,phase:'Detected'});
  await cmd('incident',{...incident,phase:'Acknowledged'});
  assert.equal((await status()).state,'Degraded');
  await cmd('incident',{...incident,phase:'Resolved',state:'Operational',cause:'Test outage',prevention:'Test alerts'});
  const [history]=(await cmd('health')).incidents;
  assert.ok(history.acknowledged && history.resolved);
  assert.equal((await status()).state,'Operational');
});
