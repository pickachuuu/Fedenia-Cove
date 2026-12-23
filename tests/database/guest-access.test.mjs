import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluster } from './cluster.mjs';
import { accessEmail, digest } from '../../supabase/functions/guest-checkout/manage.ts';
import { sendTestConfirmation } from '../../supabase/functions/_shared/demo/resend.ts';

test('single-use links and guest sessions expire, respect booking source and require service access',async t=>{
  const {pool}=await cluster(t);
  const property=(await pool.query('select id from properties')).rows[0].id;
  const email='demo@example.test';
  const guestId=crypto.randomUUID();
  const reservations=['website','staff'].map(source=>({reference:source.toUpperCase(),source,guestId,guest:{email},status:'confirmed'}));
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)",[property,crypto.randomUUID(),{reservations,guests:[{id:guestId,email,name:'Guest'}]}]);
  const call=async(action,link,ref='WEBSITE',session='')=>
    (await pool.query('select demo_guest_access($1,$2,$3,$4,$5,$6) as result',
      [property,action,await digest(link),ref,email,await digest(session)])).rows[0].result;
  assert.equal(await call('issue','staff','STAFF'),null);
  assert.equal(await call('redeem','staff','STAFF','invalid'),null);
  assert.equal(await call('issue','expired'),'WEBSITE');
  await pool.query("update operations_demo.guest_access set expires_at=now()-interval '1 second'");
  assert.equal(await call('redeem','expired'),null);
  assert.equal(await call('issue','valid'),'WEBSITE');
  assert.equal(await call('read','valid'),null);
  const attempts=await Promise.all(['a','b'].map(session=>call('redeem','valid','WEBSITE',session)));
  assert.equal(attempts.filter(Boolean).length,1);
  const session=attempts[0]?'a':'b';
  assert.equal(await call('read',session),'WEBSITE');
  await pool.query("update operations_demo.guest_access set expires_at=now()-interval '1 second'");
  assert.equal(await call('read',session),null);
  const client=await pool.connect();
  try {
    for (const role of ['anon','authenticated']) {
      await client.query('set role '+role);
      await assert.rejects(client.query("select demo_guest_access($1,'read','x')",[property]),/permission denied/);
      await assert.rejects(client.query('select * from operations_demo.guest_access'),/permission denied/);
      await client.query('reset role');
    }
  } finally {client.release(true);}
});

test('the single-use URL is clickable in HTML and sent only to the configured test inbox',async()=>{
  const token=crypto.randomUUID();
  const url='http://localhost:4321/manage-booking/#'+token;
  const mailbox='demo@example.test';
  const message={id:crypto.randomUUID(),testRecipient:mailbox,recipient:'private@example.test',status:'pending',...accessEmail('FC-1234','http://localhost:4321',token)};
  let payload;
  await sendTestConfirmation(message,'mock',mailbox,async(_,init)=>{
    payload=JSON.parse(init.body);
    return Response.json({id:crypto.randomUUID()});
  });
  assert.deepEqual(payload.to,[mailbox]);
  assert.ok(payload.html.includes('href="'+url+'"'));
  assert.ok(payload.text.includes(url));
  assert.match(payload.subject, /Manage your booking · FC-1234/);
  for (const body of [payload.html, payload.text]) assert.match(body, /Booking reference: FC-1234/);
});
