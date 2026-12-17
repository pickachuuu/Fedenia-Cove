import assert from 'node:assert/strict';
import { Webhook } from 'svix';
import { today } from '@internationalized/date';
import { addDays } from '../../supabase/functions/_shared/demo/preview-data.ts';

const [address,property]=Deno.args;
assert.match(address,/^127\.0\.0\.1:\d+$/);
const origin='http://'+address;
const secret='whsec_'+btoa(crypto.randomUUID());
const config:Record<string,string>={
  SUPABASE_URL:origin, OPERATIONS_PROPERTY_ID:property, SUPABASE_SERVICE_ROLE_KEY:'mock',
  BOOKING_SCHEDULE_KEY:'qa-worker', BOOKING_TEST_RECIPIENT:'inbox@example.test',
  RESEND_BOOKINGS_API_KEY:'mock', RESEND_BOOKING_WEBHOOK_SECRET:secret,
};
Deno.env.get=key=>config[key];
const localFetch=globalThis.fetch;
const emails:{attempt:string;provider:string;subject:string}[]=[];
let rateLimited = false;
globalThis.fetch=async(input,init)=>{
  const req=new Request(input,init);
  if (new URL(req.url).origin===origin) return localFetch(req);
  assert.equal(req.url,'https://api.resend.com/emails');
  const payload=await req.json();
  assert.deepEqual(payload.to,['inbox@example.test']);
  assert.match(payload.subject,/^\[TEST\]/);
  if (!rateLimited) {
    rateLimited = true;
    return Response.json({message:'Too many requests'}, {status:429});
  }
  const provider=crypto.randomUUID();
  emails.push({attempt:payload.tags[0].value,provider,subject:payload.subject});
  return Response.json({id:provider});
};
type Handler=(r:Request)=>Promise<Response>;
let handler:Handler;
Object.assign(Deno,{serve:(fn:Handler)=>{handler=fn;}});
await import('../../supabase/functions/operations-demo/index.ts');
const staff=handler!;
await import('../../supabase/functions/booking-schedule/index.ts');
const schedule=handler!;
await import('../../supabase/functions/booking-delivery/index.ts');
const receipt=handler!;
const call=(fn:Handler,body:unknown,token='qa-session')=>fn(new Request(origin,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}));
const load=async()=>{
  const result=await (await call(staff,{kind:'load'})).json();
  assert.ok(result.snapshot,JSON.stringify(result.error));
  return result.snapshot;
};
assert.equal((await call(staff,{kind:'load'},'expired')).status,401);
assert.equal((await call(staff,{emailSettings:{action:'settings'}})).status,403);
const change=async(command:unknown)=>{
  const {version}=await load();
  const input={version,change:command};
  const result=await (await call(staff,input)).json();
  assert.ok(result.snapshot,JSON.stringify(result.error));
  assert.equal((await (await call(staff,input)).json()).stale,true);
  return result.snapshot;
};
const date=today('Asia/Manila').toString();
const draft={arrival:addDays(date,90),departure:addDays(date,92),partySize:2,quantities:{'guest-room':1},
  guest:{name:'Edge Sample',email:'edge-sample@example.test',phone:''}};
const saved=await change({kind:'create',draft});
const booking=saved.reservations.find((r:{guest:{name:string}})=>r.guest.name===draft.guest.name);
assert.equal(booking.status,'pending');
const reference=booking.reference;
const scheduler=()=>call(schedule,{},'qa-worker');
assert.equal((await scheduler()).status,503);
assert.equal((await scheduler()).status,200);
assert.equal(emails.length,0, 'no retry before backoff expires');
const advance = async (path:string) => {
  const res=await localFetch(origin+path,{method:'POST'});
  assert.equal(await res.json(),1);
};
await advance('/retry-due');
const batches=await Promise.all([scheduler(),scheduler()]);
assert.deepEqual(batches.map(b=>b.status).sort(),[200,503]);
assert.equal(emails.length,1);
await advance('/age-claim');
await scheduler();
assert.equal(emails.length,1, 'never resend a potentially accepted message');
assert.ok((await load()).communications.some((c:{id:string;status:string})=>
  c.id===emails[0].attempt && c.status==='unknown'));
await change({kind:'payment',reference,payment:{amount:booking.deposit/2,reference:'SYNTHETIC'}});
const shorter={...draft,departure:addDays(date,91)};
const revised=await change({kind:'edit',reference,draft:shorter});
assert.equal(revised.reservations.find((b:{reference:string})=>b.reference===reference).status,'confirmed');
const early=await call(staff,{version:(await load()).version,change:{kind:'check-in',reference}});
assert.ok((await early.json()).error);
assert.equal((await load()).reservations.find((b:{reference:string})=>b.reference===reference).checkedInAt,undefined);
await change({kind:'edit',reference,draft:{...shorter,partySize:1}});
await change({kind:'cancel',reference});
await scheduler();
assert.equal(emails.length,4);
for(const mail of emails){
  const now=new Date(), id=crypto.randomUUID();
  const body=JSON.stringify({type:'email.delivered',created_at:now.toISOString(),data:{email_id:mail.provider,tags:{booking_attempt:mail.attempt}}});
  const headers={'svix-id':id,'svix-timestamp':String(Math.floor(now.getTime()/1000)),'svix-signature':new Webhook(secret).sign(id,now,body)};
  for(let n=0;n<2;n++)assert.equal((await receipt(new Request(origin,{method:'POST',body,headers}))).status,204);
}
const history=(await load()).communications.filter((item:{reference:string})=>item.reference===reference);
assert.equal(history.length,5);
assert.equal(history.filter((m:{status:string})=>m.status==='failed').length,1);
assert.equal(history.filter((m:{delivery:string})=>m.delivery==='delivered').length,4);
console.log('Four demo sends captured locally. Backoff, competing retries, lost status, five stale saves and eight callbacks checked.');
