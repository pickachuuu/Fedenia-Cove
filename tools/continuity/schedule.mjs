// Foreground local drill. No launch agents, cron changes or outbound notifications.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {tick} from './monitor.mjs';

const [mode,path,dir]=process.argv.slice(2);
if(!['monitor','watchdog','backup'].includes(mode)) throw Error('Expected monitor, watchdog or backup');
const period=mode==='backup'?3600000:60000;
do {
  const start=Date.now();
  try {
    const config=JSON.parse(readFileSync(path,'utf8'));
    if(mode==='backup'){
      const {key,vault,database,media,settings}=config;
      try {
        await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./backup.mjs',import.meta.url)),
          key,vault,database,media,settings],{timeout:120000});
      } catch {
        writeFileSync(join(vault,'verified.json'),JSON.stringify({verified:0}),{mode:0o600});
        throw Error('Backup failed');
      }
    }else await tick(config,dir,start,mode==='watchdog');
  } catch {
    console.error(new Date().toISOString(),mode,'drill failed. Check the inputs and last successful heartbeat.');
    if(process.env.DRILL_ONCE) process.exitCode=1;
  }
  if(process.env.DRILL_ONCE) break;
  await pause(Math.max(1000,start+period-Date.now()));
}while(true);
