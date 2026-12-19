import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import http from 'node:http';
import { cluster } from './cluster.mjs';

// Emulate the Auth identity and PostgREST transport. All business logic runs
// inside the real Edge entry points and migrated PostgreSQL stored procedures.
test('Edge handlers → PostgreSQL → simulated provider → signed delivery receipt', {timeout:45000}, async t=>{
  const {pool}=await cluster(t);
  const property=(await pool.query('select id from properties')).rows[0].id;
  const user=crypto.randomUUID();
  await pool.query('insert into auth.users(id) values ($1)',[user]);
  await pool.query("insert into staff_memberships(property_id,user_id,role,is_active) values ($1,$2,'reservations_staff',true)",[property,user]);
  const admin=crypto.randomUUID();
  await pool.query('insert into auth.users(id) values ($1)',[admin]);
  await pool.query("insert into staff_memberships(property_id,user_id,role,is_active) values ($1,$2,'resort_admin',true)",[property,admin]);
  const permitted = new Set(['demo_space_photo','demo_photo_cleanup','save_demo_space','read_operations_demo','save_operations_demo','staff_role_for_member',
    'finish_demo_confirmation','demo_email_candidates','claim_demo_email','record_booking_delivery']);
  const errors=[];
  let loseResult = true;
  const server=http.createServer(async(req,res)=>{
    const path=req.url.split('?')[0];
    const reply=(out,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(out));
    };
    if(path==='/auth/v1/user'){
      if(req.headers.authorization==='Bearer qa-admin') return reply({id:admin,email_confirmed_at:new Date().toISOString(),email:'admin@example.test'});
      if(req.headers.authorization!=='Bearer qa-session') return reply({message:'Expired'},401);
      return reply({id:user,email_confirmed_at:new Date().toISOString(),email:'staff@example.test'});
    }
    if (path==='/retry-due' || path==='/age-claim') {
      const query=path==='/retry-due'
        ? "update operations_demo.communications set retry_at=now() where retry_at>now() and not superseded"
        : "update operations_demo.communications set claimed_at=now()-interval '11 minutes' where record->>'status'='pending'";
      const result=await pool.query(query);
      if (path==='/age-claim') loseResult=false;
      return reply(result.rowCount);
    }
    const fn=path.split('/').at(-1);
    if(!permitted.has(fn))return reply({},404);
    let data='';
    for await (const chunk of req) data+=chunk;
    const args=JSON.parse(data);
    if (loseResult && fn==='finish_demo_confirmation' && args.p_result.status==='accepted') {
      return reply({message:'Simulated outage'},500);
    }
    const client=await pool.connect();
    try {
      assert.equal(args.p_property_id,property);
      const placeholders=Object.keys(args).map((key,index)=>{
        assert.match(key,/^p_[a-z_]+$/);
        return key+' => $'+(index+1);
      });
      await client.query('set role service_role');
      const membership=fn==='staff_role_for_member';
      const sql=(membership?'select * from ':'select ')+'public.'+fn+'('+placeholders.join(',')+')';
      const {rows}=await client.query(sql,Object.values(args));
      if (fn==='demo_photo_cleanup') return reply(rows.map(row=>row[fn]));
      return reply(membership ? rows : rows[0][fn]);
    } catch(e) {
      errors.push(e.message);
      reply({message:'Local RPC failed'},500);
    } finally {client.release(true);}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  const local='127.0.0.1:'+server.address().port;
  try {
    const result=await promisify(execFile)(process.env.DENO_BIN||'deno',[
      'run','--no-lock','--cached-only','--allow-net='+local,'--config','tests/database/deno.json',
      'tests/database/edge-flow.ts',local,property
    ],{timeout:30000});
    t.diagnostic(result.stdout.trim());
  } finally {
    assert.deepEqual(errors,[]);
  }
  const {rows}=await pool.query(`select record->>'kind' kind,record->>'delivery' delivery
    from operations_demo.communications where record->>'testRecipient'='inbox@example.test' and not superseded order by position`);
  assert.deepEqual(rows,['pending','confirmation','update','cancellation'].map(kind=>({kind,delivery:'delivered'})));
});
