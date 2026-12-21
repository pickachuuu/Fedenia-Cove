import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {snapshot} from '../../tools/continuity/backup.mjs';

test('local backup scheduler deduplicates slots, flags failures and rotates verified copies',t=>{
  const root=mkdtempSync(join(tmpdir(),'backup-'));
  t.after(()=>rmSync(root,{force:true,recursive:true}));
  const source=join(root,'source'),vault=join(root,'vault'),key=join(root,'key'),path=join(root,'settings.json');
  mkdirSync(source);
  const bytes=randomBytes(32);
  writeFileSync(key,bytes,{mode:0o600});
  writeFileSync(join(source,'fixture'),'sample');
  writeFileSync(path,JSON.stringify({vault,key,database:source,media:source,settings:source}));
  const run=()=>execFileSync(process.execPath,['tools/continuity/schedule.mjs','backup',path],
    {env:{...process.env,DRILL_ONCE:'1'},stdio:'pipe'});
  run();run();
  assert.equal(readdirSync(vault).filter(f=>f.endsWith('.gcm')).length,3);
  writeFileSync(key,randomBytes(32));
  assert.throws(run);
  assert.equal(JSON.parse(readFileSync(join(vault,'verified.json'))).verified,0);
  for(let i=0;i<40;i++) snapshot(vault,bytes,'config',source,Date.now()+i*86400000);
  const count=readdirSync(vault).filter(f=>f.startsWith('config-')).length;
  assert.ok(count>=30 && count<=32);
});
