import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { cluster } from './cluster.mjs';

// Local Auth and PostgREST adapters for the real Edge handlers and database.
export async function edgeFixture(t, { user=crypto.randomUUID(), token='qa-session', simulateOutage=false }={}) {
  const {pool}=await cluster(t);
  const property=(await pool.query('select id from properties')).rows[0].id;

  await pool.query('insert into auth.users(id) values ($1)',[user]);
  await pool.query("insert into staff_memberships(property_id,user_id,role,is_active) values ($1,$2,'reservations_staff',true)",[property,user]);
  const admin=crypto.randomUUID();
  await pool.query('insert into auth.users(id) values ($1)',[admin]);
  await pool.query("insert into staff_memberships(property_id,user_id,role,is_active) values ($1,$2,'resort_admin',true)",[property,admin]);
  const permitted = new Set(['payment_store','payment_report','demo_continuity','commit_demo_attempt','demo_guest_access','demo_space_photo','demo_photo_cleanup','save_demo_space','read_operations_demo','save_operations_demo','staff_role_for_member',
    'finish_demo_confirmation','demo_email_candidates','claim_demo_email','record_booking_delivery']);
  const errors=[];
  let loseResult = simulateOutage;
  let loseSave = false;
  const concepts = new Map();
  const server=http.createServer(async(req,res)=>{
    const path=req.url.split('?')[0];
    const reply=(out,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(out));
    };
    const thumbnail = path.match(/^\/storage\/v1\/object\/resort-media\/([^/]+)\/spaces\/([^/]+)\/thumbnail\.webp$/);
    if (concepts.size && (path === '/functions/v1/guest-photo' || thumbnail?.[1] === property)) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const photo = concepts.get(thumbnail ? thumbnail[2] : params.get('id'));
      const size = thumbnail ? 'thumbnail' : params.get('size');
      if (!photo || !['card','thumbnail','gallery'].includes(size)) return reply({},404);
      try {
        const image = await readFile('apps/website/public/booking-concepts/' + photo + '-' + size + '.webp');
        res.writeHead(200, {'Content-Type': 'image/webp'});
        return res.end(image);
      } catch { return reply({},404); }
    }
    if(path==='/auth/v1/user'){
      if(req.headers.authorization==='Bearer qa-admin') return reply({id:admin,email_confirmed_at:new Date().toISOString(),email:'admin@example.test'});
      if(req.headers.authorization!=='Bearer '+token) return reply({message:'Expired'},401);
      return reply({id:user,email_confirmed_at:new Date().toISOString(),email:'staff@example.test'});
    }
    if (simulateOutage && (path==='/retry-due' || path==='/age-claim')) {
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
      if (loseSave && fn==='save_operations_demo' && rows[0][fn]===true) {
        loseSave=false;
        return reply({message:'Response lost after commit'},503);
      }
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
  t.after(()=>assert.deepEqual(errors,[]));
  return {pool,property,user,admin,local,concepts,loseNextSaveResponse:()=>{loseSave=true;},
    expectRpcFailure:pattern=>assert.match(errors.shift(),pattern)};
}
