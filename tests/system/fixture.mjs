import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { edgeFixture } from '../database/edge-fixture.mjs';

export const websitePort = process.env.TEST_WEBSITE_PORT || '4695';
assert.match(websitePort, /^\d{1,5}$/);

export async function systemFixture(t, identity) {
  let server;
  // Stop the listener even if a later database teardown assertion fails.
  t.after(()=>server?.kill());
  const db = await edgeFixture(t,identity);
  server = spawn(process.env.DENO_BIN || 'deno', [
    'run','--cached-only','--no-lock','--allow-net=127.0.0.1','--config','tests/database/deno.json',
    'tests/system/server.ts',db.local,db.property,websitePort,identity?.payments?'payments':'demo',
  ], {stdio:['ignore','pipe','inherit']});
  const port = await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.once('exit',code=>reject(Error('Edge server exited with code '+code)));
    once(server.stdout,'data',{signal:AbortSignal.timeout(10000)})
      .then(([data])=>resolve(Number(data.toString().trim())),reject);
  });
  assert.ok(Number.isInteger(port) && port>0);
  const origin = 'http://127.0.0.1:'+port;
  const snapshot = async () => (await db.pool.query(
    'select read_operations_demo($1,$2) as data',[db.property,db.user])).rows[0].data;
  return {...db,origin,snapshot};
}
