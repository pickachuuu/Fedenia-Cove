import {restore,snapshot} from '../../tools/continuity/backup.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluster } from './cluster.mjs';
import { createWorkspace } from '../../supabase/functions/_shared/demo/workspace.ts';
import { applyChange } from '../../supabase/functions/operations-demo/actions.ts';
import { demoRequest } from '../../supabase/functions/_shared/demo/commands.ts';
import { dueEmails, scheduledMessage } from '../../supabase/functions/_shared/demo/email-templates.ts';

test('isolated PostgreSQL booking lifecycle', async t => {
  const { pool: db, restoreCopy } = await cluster(t);
  const prop = (await db.query('select id from properties')).rows[0].id;
  const staff = [crypto.randomUUID(),crypto.randomUUID()];
  const day='2027-05-12';
  const room={ id:'suite',name:'Suite',physical:[{id:'suite-1',name:'Suite 1'}],occupancy:2,capacity:1,nightlyPrice:400000 };
  const draft = {arrival:day, departure:'2027-05-13',partySize:2,quantities:{suite:1},
    guest:{name:'QA Guest',email:'test@example.test',phone:'09171234567'}};
  const scalar = async (sql,params,connection=db) => (await connection.query('select '+sql+' as result',params)).rows[0].result;
  const read = (p=prop) => scalar('read_operations_demo($1,$2)',[p,staff[0]]);
  const commit = (version,kind,changes,actor=staff[0],connection=db) =>
    scalar('save_operations_demo($1,$2,$3,$4,$5)',[prop,actor,version,kind,changes],connection);
  function prepare(snapshot,change) {
    const store = createWorkspace(day, 'QA', false);
    store.setState(snapshot);
    const before = store.getState();
    const result = applyChange(store,demoRequest.parse({version:snapshot.version,change}).change);
    const after = store.getState();
    const changes = Object.fromEntries(['rooms','guests','reservations','notes','communications','notifications']
      .map(key=>[key,after[key].filter(row=>!before[key].includes(row))]));
    return {...result,changes};
  }
  assert.equal(await commit(0,'seed',{rooms:[room]}),true);
  const original = await read();
  assert.equal(original.version,1);
  const reference = 'SAMPLE-001';
  await t.test('concurrent sessions see one winner, reload sees no inventory', async () => {
    const commands = staff.map((actor,i)=>prepare(original,{kind:'create',draft:{...draft,guest:{...draft.guest,name:'Example '+i,email:i+'@example.test',phone:''}}}));
    assert.ok(commands.every(cmd=>cmd.reference===reference));
    const clients = await Promise.all(staff.map(()=>db.connect()));
    try {
      await clients[0].query('begin');
      const winner=await commit(1,'create',commands[0].changes,staff[0],clients[0]);
      const loser=commit(1,'create',commands[1].changes,staff[1],clients[1]);
      await clients[0].query('commit');
      assert.deepEqual([winner,await loser],[true,false]);
    } finally { for (const client of clients) client.release(true); }
    const current=await read();
    assert.equal(current.reservations.length,1);
    assert.equal(current.guests.length,1);
    assert.ok(prepare(current,{kind:'create',draft}).error);
  });
  await t.test('failed multi-record save rolls back guest, version and activity', async () => {
    const before = await read();
    await assert.rejects(commit(before.version,'edit',{
      guests:[{id:'orphan'}],notes:[{id:'invalid-note',reference:'does-not-exist'}]
    }), {code:'23503'});
    assert.deepEqual(await read(),before);
    assert.equal(await scalar('(select count(*)::int from operations_demo.changes where property_id=$1)',[prop]),2);
  });

  await t.test('one winner among 12 concurrent updates, stale retries never double charge', async () => {
    const current=await read();
    const changes = Array.from({length:12},(_,i)=>prepare(current,{kind:'payment',reference,
      payment:{amount:200000,reference:'receipt-'+i}}));
    assert.ok(changes.every(cmd=>!cmd.error));
    const won = await Promise.all(changes.map((cmd,i)=>commit(current.version,'payment',cmd.changes,staff[i%2])));
    assert.equal(won.filter(Boolean).length,1);
    const winner=won.indexOf(true);
    assert.equal(await commit(current.version,'payment',changes[winner].changes),false);
    const snapshot=await read();
    assert.equal(snapshot.reservations[0].status,'confirmed');
    assert.equal(snapshot.reservations[0].deposits.length,1);
    assert.equal(snapshot.communications.length,1);
    assert.ok(prepare(snapshot,{kind:'payment',reference,payment:{amount:10000,reference:'receipt-'+winner}}).error);
  });

  await t.test('scheduled email claimed once, one successful delivery, older event ignored',async ()=>{
    const snapshot=await read();
    const b=snapshot.reservations[0];
    const now=Date.parse(b.arrival+'T09:00:00+08:00')-2*86400000;
    assert.deepEqual(dueEmails(b,now),['upcoming']);
    const messages=Array.from({length:4},()=>({...scheduledMessage('upcoming',b,now),status:'pending'}));
    const claim=m=>scalar('claim_demo_email($1,$2,$3)',[prop,b,m]);
    await scalar("demo_email_settings($1,'upcoming',false)",[prop]);
    assert.equal(await claim(messages[0]),false);
    await scalar("demo_email_settings($1,'upcoming',true)",[prop]);
    const won=await Promise.all(messages.map(claim));
    assert.equal(won.filter(Boolean).length,1);
    const m=messages[won.indexOf(true)], provider=crypto.randomUUID();
    const event=(kind,offset=0)=>scalar('record_booking_delivery($1,$2,$3,$4,$5)',
      [prop,m.id,provider,kind,new Date(now+offset)]);
    assert.equal(await event('delivered'),false);
    assert.equal(await scalar('finish_demo_confirmation($1,$2,$3)',[prop,m.id,{status:'accepted',providerId:provider}]),true);
    assert.equal(await event('delivered'),true);
    await event('delayed',-500);await event('delayed',500);
    const current=await read();
    assert.equal(current.communications.find(c=>c.id===m.id).delivery,'delivered');
    assert.equal(current.communications.length,2);
  });

  await t.test('scheduled rate limits back off, race safely and stop after three attempts',async()=>{
    const b=(await read()).reservations[0];
    const make=()=>({...scheduledMessage('arrival',b,Date.now()),status:'pending',testRecipient:'test@example.test'});
    const claim=m=>scalar('claim_demo_email($1,$2,$3)',[prop,b,m]);
    const excluded=async()=>(await scalar('demo_email_candidates($1)',[prop]))[0].excluded.includes('arrival');
    let message=make();
    assert.ok(await claim(message));
    for(let attempt=1;attempt<=3;attempt++) {
      const reject=()=>scalar('finish_demo_confirmation($1,$2,$3)',[prop,message.id,{status:'failed',retryable:true}]);
      assert.ok(await reject());
      const version=(await read()).version;
      assert.ok(await reject());
      assert.equal((await read()).version,version);
      assert.ok(await excluded());
      assert.equal(await claim(make()),false);
      const result=await db.query("update operations_demo.communications set retry_at=now() where id=$1 and retry_at is not null",[message.id]);
      assert.equal(result.rowCount,attempt<3 ? 1 : 0);
      if(attempt===3) break;
      assert.equal(await excluded(),false);
      await scalar("demo_email_settings($1,'arrival',false)",[prop]);
      assert.equal(await claim(make()),false);
      await scalar("demo_email_settings($1,'arrival',true)",[prop]);
      const contenders=[make(),make(),make()];
      const claims=await Promise.all(contenders.map(claim));
      assert.equal(claims.filter(Boolean).length,1);
      message=contenders[claims.indexOf(true)];
    }
    assert.equal((await read()).communications.filter(c=>c.kind==='arrival').length,3);
  });

  await t.test('stale or uncertain claims require a matching signed event, never a fresh claim',async()=>{
    const b=(await read()).reservations[0];
    for(const kind of ['thanks','review','reminder']) {
      const m={...scheduledMessage(kind,b,Date.now()),status:'pending',testRecipient:'test@example.test'};
      const claim=()=>scalar('claim_demo_email($1,$2,$3)',[prop,b,{...m,id:crypto.randomUUID()}]);
      assert.ok(await scalar('claim_demo_email($1,$2,$3)',[prop,b,m]));
      const lookup=async()=>(await read()).communications.find(c=>c.id===m.id);
      if(kind==='thanks') {
        await db.query("update operations_demo.communications set claimed_at=now()-interval '11 minutes' where id=$1",[m.id]);
      } else if(kind==='review') {
        await scalar('finish_demo_confirmation($1,$2,$3)',[prop,m.id,{status:'unknown',reason:'timeout'}]);
      }
      assert.ok((await scalar('demo_email_candidates($1)',[prop]))[0].excluded.includes(kind));
      assert.equal((await lookup()).status,kind==='reminder'?'pending':'unknown');
      assert.equal(await claim(),false);
      const provider=crypto.randomUUID();
      const event=id=>scalar("record_booking_delivery($1,$2,$3,'delivered',now())",[prop,m.id,id]);
      const version=(await read()).version;
      assert.ok(await event(provider));
      assert.ok(await scalar('finish_demo_confirmation($1,$2,$3)',[prop,m.id,{status:'accepted',providerId:provider}]));
      assert.equal((await read()).version,version+Number(kind==='reminder'));
      assert.ok(await event(crypto.randomUUID()));
      const saved=await lookup();
      assert.equal(saved.status,'accepted');
      assert.equal(saved.providerId,provider);
      assert.equal(saved.delivery,'delivered');
      assert.equal(saved.reason,undefined);
      assert.equal(await claim(),false);
    }
  });

  await t.test('corrected contact reopens a skipped notice only once',async()=>{
    const b=(await read()).reservations[0];
    const m=scheduledMessage('expired',b,Date.now());
    const claim=message=>scalar('claim_demo_email($1,$2,$3)',[prop,b,message]);
    assert.ok(await claim({...m,recipient:'',status:'skipped'}));
    assert.equal((await scalar('demo_email_candidates($1)',[prop]))[0].excluded.includes('expired'),false);
    const retry=()=>claim({...m,id:crypto.randomUUID(),testRecipient:'test@example.test',status:'pending'});
    assert.ok(await retry());
    assert.equal(await retry(),false);
  });

  await t.test('cancellation rejects stale edits and releases the last unit after reconnect', async()=>{
    const before = await read();
    const cancel=prepare(before,{kind:'cancel',reference});
    const edit=prepare(before,{kind:'edit',reference,draft:{...draft,partySize:1}});
    assert.ok(!cancel.error && !edit.error);
    assert.equal(await commit(before.version,'cancel',cancel.changes),true);
    assert.equal(await commit(before.version,'edit',edit.changes),false);
    const current=await read();
    assert.equal(current.reservations[0].partySize,2);
    assert.equal(current.communications.filter(c=>c.kind==='cancellation').length,1);
    assert.ok(prepare(current,{kind:'create',draft}).reference);
  });

  await t.test('another property cannot see these bookings, browser roles cannot access demo RPCs',async()=>{
    const other=crypto.randomUUID();
    await db.query("insert into properties values ($1,'Other','Asia/Manila')",[other]);
    assert.equal(await scalar("save_operations_demo($1,$2,0,'seed','{}')",[other,staff[1]]),true);
    const isolated=await read(other);
    for(const key of ['guests','notes','reservations','communications','notifications'])assert.deepEqual(isolated[key],[]);
    for(const role of ['anon','authenticated']) {
      const c=await db.connect();
      try {
        await c.query('set role '+role);
        await assert.rejects(c.query('select * from operations_demo.reservations'),{code:'42501'});
        await assert.rejects(c.query('select read_operations_demo($1,$2)',[prop,staff[0]]),{code:'42501'});
        await assert.rejects(commit(0,'seed',{},staff[0],c),{code:'42501'});
        await assert.rejects(c.query('select demo_email_settings($1)',[prop]),{code:'42501'});
      }finally{ c.release(true); }
    }
  });

  await t.test('staff membership visibility follows identity, property and active status', async()=>{
    for(const id of staff) {
      await db.query('insert into auth.users(id) values ($1)',[id]);
      await db.query("insert into staff_memberships(property_id,user_id,role,is_active) values ($1,$2,'reservations_staff',true)",[prop,id]);
    }
    const client=await db.connect();
    try {
      await client.query('set role authenticated');
      await client.query("select set_config('test.uid',$1,false)",[staff[0]]);
      const roleFor=id=>client.query('select role from staff_role_for_member($1,$2)',[prop,id]);
      assert.equal((await roleFor(staff[0])).rowCount,1);
      assert.equal((await roleFor(staff[1])).rowCount,0);
      await db.query('update staff_memberships set is_active=false where user_id=$1',[staff[0]]);
      assert.equal((await roleFor(staff[0])).rowCount,0);
    }finally{client.release(true);}
  });
  await t.test('invite activation requires matching confirmed account and cannot repeat', async()=>{
    const id=crypto.randomUUID();
    const email='invited@example.test';
    await db.query("insert into staff_invitations(property_id,email,role) values($1,$2,'reservations_staff')",[prop,email]);
    await db.query("insert into auth.users(id,email,invited_at) values($1,$2,now())",[id,email]);
    const c=await db.connect();
    try {
      await c.query('set role authenticated');
      await c.query("select set_config('test.uid',$1,false)",[id]);
      const activate=()=>c.query('select complete_staff_onboarding($1)',[prop]);
      await assert.rejects(activate(),{code:'PT403'});
      await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id]);
      await assert.rejects(activate(),{code:'PT400'});
      await db.query("update auth.users set encrypted_password='dummy',raw_user_meta_data=jsonb_build_object('full_name','Sample Staff') where id=$1",[id]);
      await activate();
      await assert.rejects(activate(),{code:'PT403'});
      assert.equal((await c.query('select role from staff_role_for_member($1,$2)',[prop,id])).rows[0].role,'reservations_staff');
      assert.equal((await db.query("select * from staff_access_audit where actor_user_id=$1 and action='accept_invitation'",[id])).rowCount,1);
    }finally{ c.release(true); }
  });
  await t.test('hold expiry beats a delayed payment save, stale request cannot reclaim inventory', async()=>{
    const before=await read();
    const clock = await scalar('clock_timestamp()',[]);
    const holdUntil = new Date(clock.getTime()+300).toISOString();
    const create=prepare(before,{kind:'create',draft:{...draft,quantities:{},wholeResort:{total:600000,deposit:300000,holdUntil}}});
    assert.ok(create.reference,create.error);
    assert.ok(await commit(before.version,'create',create.changes));
    const pending=await read();
    const pay=prepare(pending,{kind:'payment',reference:create.reference,payment:{amount:300000,reference:'DELAYED'}});
    assert.ok(!pay.error,pay.error);
    // Hold the property lock across the deadline without changing the revision.
    const locker = await db.connect();
    try {
      await locker.query('begin');
      await locker.query('select version from operations_demo.revisions where property_id=$1 for update',[prop]);
      const delayed = commit(pending.version,'payment',pay.changes);
      await locker.query('select pg_sleep(greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp()))) + 0.02)',[holdUntil]);
      await locker.query('commit');
      assert.equal(await delayed,false);
    } finally { locker.release(true); }
    assert.deepEqual(await read(),pending);
    const expiry=createWorkspace(day,'Clock',false);
    expiry.setState(pending);
    expiry.getState().expireHolds();
    const state=expiry.getState();
    const expired=state.reservations.find(r=>r.reference===create.reference);
    assert.equal(expired.status,'expired');
    const saveExpiry=await commit(pending.version,'expire',{reservations:[expired],
      notifications:state.notifications.filter(n=>!pending.notifications.includes(n))});
    assert.ok(saveExpiry);
    assert.equal(await commit(pending.version,'payment',pay.changes),false);
    const current=await read();
    const final=current.reservations.find(r=>r.reference===create.reference);
    assert.equal(final.status,'expired');
    assert.equal(final.deposits.length,0);
    assert.equal(current.communications.filter(c=>c.reference===create.reference).length,0);
    assert.ok(prepare(current,{kind:'create',draft:{...draft,separateGuest:true}}).reference);
  });
  await t.test('maintenance and a last-unit booking cannot both commit',async()=>{
    const current=await read();
    const create={kind:'create',draft:{...draft,separateGuest:true}};
    const block={kind:'block',id:'suite',block:{arrival:day,departure:draft.departure,units:1,reason:'QA closure',kind:'maintenance'}};
    const orders=[block,create].map(command=>prepare(current,command));
    for (const order of orders) assert.equal(order.error, undefined);
    const [blocked,booked]=await Promise.all([
      commit(current.version,'block',orders[0].changes),
      commit(current.version,'create',orders[1].changes,staff[1]),
    ]);
    assert.notEqual(blocked,booked);
    const after=await read();
    assert.ok(prepare(after,blocked ? create : block).error);
    assert.equal(after.guests.length,current.guests.length+Number(booked));
    assert.equal(after.reservations.length,current.reservations.length+Number(booked));
  });
  await t.test('cold copy restored to a fresh data directory preserves bookings and communication history',async()=>{
    const before=await read();
    const restored=await restoreCopy((source,target,dir)=>{
      const key=randomBytes(32), vault=join(dir,'vault');
      const file=snapshot(vault,key,'database',source);
      assert.throws(()=>restore(file,randomBytes(32),target));
      restore(file,key,target);
      const media=snapshot(vault,key,'media','apps/website/public/booking-concepts');
      restore(media,key,join(dir,'photos'));
      assert.deepEqual(readFileSync(join(dir,'photos/room-1.webp')),readFileSync('apps/website/public/booking-concepts/room-1.webp'));
      const config=snapshot(vault,key,'config','supabase/migrations');
      restore(config,key,join(dir,'migrations'));
      const migration='20261221000500_demo_continuity.sql';
      assert.deepEqual(readFileSync(join(dir,'migrations',migration)),readFileSync('supabase/migrations/'+migration));
      writeFileSync(media,Buffer.alloc(60));
      assert.throws(()=>restore(media,key,join(dir,'tampered')));
    });
    const after=await scalar('read_operations_demo($1,$2)',[prop,staff[0]],restored);
    assert.deepEqual(after,before);
  });
});
