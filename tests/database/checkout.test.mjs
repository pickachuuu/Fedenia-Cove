import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluster } from './cluster.mjs';
import { guestCatalog } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { checkout, command } from '../../supabase/functions/guest-checkout/checkout.ts';
import { createWorkspace } from '../../supabase/functions/_shared/demo/workspace.ts';
import { applyChange } from '../../supabase/functions/operations-demo/actions.ts';

test('website and staff compete for the same hold, payment and confirmation', async t => {
  const {pool} = await cluster(t);
  const property = (await pool.query('select id from properties')).rows[0].id;
  const staff = crypto.randomUUID(), website = crypto.randomUUID();
  const read = async () => (await pool.query('select read_operations_demo($1,$2) as snapshot',
    [property,staff])).rows[0].snapshot;
  const save = async (version, actor, action, changes) => (await pool.query(
    'select save_operations_demo($1,$2,$3,$4,$5) as saved',
    [property,actor,version,action,changes])).rows[0].saved;

  const [[id,slug]] = guestCatalog;
  const room = {id,name:'Suite',capacity:1,physical:[{id:'101',name:'101'}],occupancy:2,nightlyPrice:400000};
  assert.ok(await save(0,staff,'seed',{rooms:[room]}));
  const token = crypto.randomUUID();
  const dates = {arrival:'2028-05-01',departure:'2028-05-02'};
  const guest = {name:'QA Guest',email:'test@example.test',phone:'09171234567'};
  const hold = command.parse({action:'hold',token,accepted:true,...dates,guest,partySize:2,
    lines:[{id:slug,quantity:1,nightly:400000,start:840,end:720}],total:400000,deposit:200000});
  const initial = await read();
  const held = await checkout(hold,initial,dates.arrival);
  assert.ok(held.changes,held.error);
  assert.ok(await save(initial.version,website,'website-checkout',held.changes));
  const pending = await read();
  const store = createWorkspace(dates.arrival,'Staff',false);
  store.setState(pending);
  const draft = {...dates,guest,partySize:2,quantities:{[id]:1},separateGuest:true};
  assert.match(applyChange(store,{kind:'create',draft}).error,/Only 0/);

  const payment = command.parse({action:'pay',token,amount:200000,currency:'PHP',plan:'deposit',outcome:'success'});
  const online = await checkout(payment,pending,dates.arrival);
  assert.ok(online.changes,online.error);
  const offline = applyChange(store,{kind:'payment',reference:held.result.reference,
    payment:{amount:200000,reference:'offline'}});
  assert.equal(offline.error,undefined);
  const {reservations,communications} = store.getState();
  const results = await Promise.all([
    save(pending.version,website,'website-checkout',online.changes),
    save(pending.version,staff,'payment',{reservations,communications}),
  ]);
  assert.equal(results.filter(Boolean).length,1);
  const final = await read();
  assert.equal(final.reservations.length,1);
  assert.equal(final.reservations[0].deposits.length,1);
  assert.equal(final.communications.length,1);
  assert.deepEqual(await checkout(payment,final,dates.arrival),{result:online.result});
});
