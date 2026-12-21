import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {tick} from '../../tools/continuity/monitor.mjs';

test('loopback monitor thresholds, deduplication, escalation, recovery and dead runner',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fc-monitor-'));
  let down=true;
  const server=createServer((req,res)=>res.end(down && req.url==='/database'?'error':'healthy'));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();rmSync(dir,{force:true,recursive:true});});
  const config={backup:join(dir,'verified.json')};
  const start=Date.now();
  writeFileSync(config.backup,JSON.stringify({verified:start}));
  for(const n of ['website','portal','auth','database','availability','checkout','photos','email'])
    config[n]={url:'http://127.0.0.1:'+server.address().port+'/'+n,contains:'healthy'};
  for(const n of [0,1,2,3,17,18,32]) await tick(config,dir,start+n*60000);
  assert.equal(JSON.parse(readFileSync(join(dir,'status.json'))).status,'Major outage');
  down=false;
  for(const n of [33,34]) await tick(config,dir,start+n*60000);
  for(const n of [37,38,39]) await tick(config,dir,start+n*60000,true);
  const alerts=readFileSync(join(dir,'alerts.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x));
  assert.deepEqual(alerts.map(x=>x.alert),['Detected','Escalated','Update','Restored','Detected']);
  assert.equal(alerts.at(-1).service,'heartbeat');
  assert.equal(alerts[0].id,alerts[3].id);
});
