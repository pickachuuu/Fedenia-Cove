import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluster } from './cluster.mjs';

test('space photo claims, stale saves and cleanup are isolated', async t => {
  const {pool} = await cluster(t);
  const scalar = async (sql, params) => (await pool.query('select ' + sql + ' as value', params)).rows[0]?.value;
  const property = await scalar('(select id from properties limit 1)');
  const actor = crypto.randomUUID(), other = crypto.randomUUID();
  const room = { id: 'suite', name:'Suite', occupancy:2, capacity:1, nightlyPrice:400000 };
  const published = (id, scope=property) => scalar('demo_guest_photo_room($1,$2)', [scope,id]);
  const photo = (action,id,owner=actor,scope=property) =>
    scalar('demo_space_photo($1,$2,$3,$4)', [scope,owner,action,id]);
  const save = (version,photoIds,owner=actor,id='suite') =>
    scalar('save_demo_space($1,$2,$3,$4,$5)',[property,owner,version,'room',{rooms:[{...room,id,photoIds}]}]);
  assert.equal(await scalar('save_operations_demo($1,$2,0,\'seed\',$3)',[property,actor,{rooms:[room]}]),true);
  const id = await photo('begin');
  await assert.rejects(save(1,[id]), /Invalid space photo/);
  assert.equal(await photo('ready',id),id);
  assert.equal(await photo('read',id),null);
  assert.equal(await published(id),null);
  await assert.rejects(save(1,[id],other), /Invalid space photo/);
  assert.equal(await save(1,[id]),true);
  assert.equal(await save(1,[]),false);
  assert.equal(await published(id),null, 'unscheduled room');
  const update = patch => pool.query("update operations_demo.rooms set record=record || $1::jsonb where property_id=$2 and id='suite'",[patch,property]);
  await update({physical:[{id:'one'}]});
  assert.equal(await published(id),'suite');
  assert.equal(await published(id,crypto.randomUUID()),null);
  await update({facility:true});
  assert.equal(await published(id),null);
  await update({facility:false,rates:[{kind:'hourly'}]});
  assert.equal(await published(id),null);
  await update({rates:[{kind:'overnight'}]});
  assert.equal(await published(id),'suite');
  await update({website:{published:true}});
  assert.equal(await published(id),'published:suite');
  await update({category:'cottage'});
  assert.equal(await published(id),null);
  await update({rates:[{kind:'day'}]});
  assert.equal(await published(id),'published:suite');
  await update({website:{published:false}});
  assert.equal(await published(id),null);
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(await scalar("has_function_privilege($1,'public.demo_guest_photo_room(uuid,uuid)','execute')",[role]),role==='service_role');
  }
  assert.equal(await photo('read',id,other),id);
  assert.equal(await photo('read',id,actor,crypto.randomUUID()),null);
  assert.equal(await photo('discard',id),null);
  await assert.rejects(save(2,[id],actor,'another'), /Invalid space photo/);
  assert.equal(await save(2,[],other),true);
  assert.equal(await published(id),null);
  assert.equal(await photo('read',id),null);
  assert.equal(await scalar('demo_photo_cleanup($1)',[property]),id);
  await assert.rejects(save(3,[id]), /Invalid space photo/);
  assert.equal(await scalar('demo_photo_cleanup($1,$2)',[property,[id]]),undefined);
  const abandoned = await photo('begin');
  await pool.query("update operations_demo.space_photos set expires_at = now() - interval '1 hour' where id=$1",[abandoned]);
  assert.equal(await scalar('demo_photo_cleanup($1)',[property]),abandoned);
  assert.equal(await scalar("has_function_privilege('authenticated','public.demo_space_photo(uuid,uuid,text,uuid)','execute')"),false);
});

test('activity images are claimed by the uploader, remain private and retire on replacement or removal', async t => {
  const { pool } = await cluster(t);
  const scalar = async (sql, params) => (await pool.query('select ' + sql + ' as value', params)).rows[0]?.value;
  const property = await scalar('(select id from properties limit 1)');
  const actor = crypto.randomUUID(), other = crypto.randomUUID(), activity = crypto.randomUUID();
  const photo = (action, id) => scalar('demo_space_photo($1,$2,$3,$4)', [property,actor,action,id]);
  const save = (version, photoId, owner = actor, id = activity) => scalar('save_demo_activity_photos($1,$2,$3,$4,$5)',
    [property,owner,version,'policy',{policy:{catalog:{addons:[{id, category:'activity',photoId}]}}}]);
  await scalar("save_operations_demo($1,$2,0,'seed',$3)", [property,actor,{rooms:[]}]);
  const first = await photo('begin');
  await assert.rejects(save(1,first),/Invalid activity photo/);
  await photo('ready',first);
  await assert.rejects(save(1,first,other),/Invalid activity photo/);
  assert.equal(await save(1,first),true);
  assert.equal(await photo('read',first),first);
  assert.equal(await scalar('demo_guest_photo_room($1,$2)',[property,first]),null);
  assert.equal(await photo('discard',first),null);
  await assert.rejects(save(2,first,actor,crypto.randomUUID()),/Invalid activity photo/);
  const next = await photo('begin');
  await photo('ready',next);
  assert.equal(await save(1,next),false);
  assert.equal(await save(2,next),true);
  assert.equal(await photo('read',first),null);
  assert.equal(await photo('read',next),next);
  assert.equal(await save(3,undefined,other),true);
  assert.equal(await photo('read',next),null);
  assert.equal(await scalar("has_function_privilege('authenticated','public.save_demo_activity_photos(uuid,uuid,bigint,text,jsonb)','execute')"),false);
});

test('read-only relocation preview finds active overnight cottages and excludes visits and cancellations', async t => {
  const {readFile} = await import('node:fs/promises');
  const {pool} = await cluster(t);
  const property = (await pool.query('select id from properties limit 1')).rows[0].id;
  const room = { id:'one',name:'Open',category:'cottage',nightlyPrice:500000,capacity:1,occupancy:2 };
  const guestId = crypto.randomUUID();
  const stay = { guestId, reference:'legacy',arrival:'2090-01-10',departure:'2090-01-11',units:[{type:room.id}],status:'confirmed' };
  const reservations = [stay,{...stay,reference:'day',departure:stay.arrival},{...stay,reference:'void',status:'cancelled'}];
  await pool.query("select save_operations_demo($1,$2,0,'seed',$3)",[property,crypto.randomUUID(),{rooms:[room],reservations,guests:[{id:guestId,name:'Sample'}]}]);
  const query = await readFile('scripts/preview-cottage-relocations.sql','utf8');
  const result = await pool.query(query.replace(":'property_id'",'$1'),[property]);
  assert.deepEqual(result.rows.map(row=>row.reference),['legacy']);
});
