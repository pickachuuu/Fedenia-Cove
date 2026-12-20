import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { edgeFixture } from './edge-fixture.mjs';

// Emulate the Auth identity and PostgREST transport. All business logic runs
// inside the real Edge entry points and migrated PostgreSQL stored procedures.
test('Edge handlers → PostgreSQL → simulated provider → signed delivery receipt', {timeout:45000}, async t=>{
  const {pool,property,local}=await edgeFixture(t,{simulateOutage:true});
  const result=await promisify(execFile)(process.env.DENO_BIN||'deno',[
    'run','--no-lock','--cached-only','--allow-net='+local,'--config','tests/database/deno.json',
    'tests/database/edge-flow.ts',local,property
  ],{timeout:30000});
  t.diagnostic(result.stdout.trim());
  const {rows}=await pool.query(`select record->>'kind' kind,record->>'delivery' delivery
    from operations_demo.communications where record->>'testRecipient'='inbox@example.test' and not superseded order by position`);
  assert.deepEqual(rows,['pending','confirmation','update','cancellation'].map(kind=>({kind,delivery:'delivered'})));
});
