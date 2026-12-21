import {readFileSync,writeFileSync,renameSync,appendFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const minute=60000;
const names=['website','portal','auth','database','availability','checkout','photos','email','backup'];
const load=path=>JSON.parse(readFileSync(path,'utf8'));
function save(path,value){
  writeFileSync(path+'.tmp',JSON.stringify(value),{mode:0o600});
  renameSync(path+'.tmp',path);
}
export function update(last={},ok,now){
  const next={...last,bad:ok?0:(last.bad||0)+1,good:ok?(last.good||0)+1:0};
  let alert;
  if (!last.id && next.bad>=3) {
    next.id=crypto.randomUUID();
    next.opened=next.updated=now;
    alert='Detected';
  } else if(last.id && next.good>=2) {
    alert='Restored';
    delete next.id;
    delete next.escalated;
  } else if(last.id && !ok && !last.escalated && now-last.opened>=15*minute) {
    alert='Escalated';
    next.escalated=true;
  } else if(last.id && !ok && now-last.updated>=30*minute){
    alert='Update';
    next.updated=now;
  }
  return {next,alert,id:last.id||next.id};
}

async function check(name,config,now){
  try{
    if(name==='backup'){
      const age=now-load(config.backup).verified;
      return age>=0 && age<=65*minute;
    }
    const {url,contains,status=200}=config[name];
    const address=new URL(url);
    if(address.hostname!=='127.0.0.1' || address.protocol!=='http:') return false;
    const response=await fetch(address,{signal:AbortSignal.timeout(6000),redirect:'error'});
    return response.status===status && !!contains && (await response.text()).includes(contains);
  }catch{return false;}
}

export async function tick(config,dir,now=Date.now(),watchdog=false){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const path=join(dir,watchdog?'watchdog.json':'heartbeat.json');
  const prior=existsSync(path)?load(path):{};
  const checks=watchdog?['heartbeat']:names;
  const results=await Promise.all(checks.map(name=>watchdog ?
    existsSync(join(dir,'heartbeat.json')) && now-load(join(dir,'heartbeat.json')).at<150000 : check(name,config,now)));
  const state={at:now};
  for(const [i,name] of checks.entries()){
    const {next,alert,id}=update(prior[name],results[i],now);
    state[name]=next;
    if(alert) appendFileSync(join(dir,'alerts.jsonl'),JSON.stringify({at:now,id,service:name,alert,
      simulated:true,to:['developer','resort manager']})+'\n',{mode:0o600});
  }
  save(path,state);
  if(!watchdog){
    const broken=names.filter(n=>state[n].id);
    const status=broken.length===0?(names.some(n=>state[n].bad)?'Checking service':'Operational'):broken.every(n=>state[n].good)?'Recovering':
      broken.includes('database')||broken.includes('website')&&broken.includes('portal')?'Major outage':
      broken.some(n=>['availability','auth','checkout','website','portal'].includes(n))?'Partial outage':'Degraded';
    save(join(dir,'status.json'),{at:now,status});
  }
  return state;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [config,dir,mode]=process.argv.slice(2);
  await tick(load(config),dir,Date.now(),mode==='watchdog');
}
