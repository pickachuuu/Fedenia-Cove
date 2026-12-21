import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

// Local drill only. Input is a stopped snapshot or a completed dump, never a running database.
const limit=512*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const tar=(args,input)=>execFileSync('tar',args,{input,maxBuffer:limit,env:{PATH:process.env.PATH,COPYFILE_DISABLE:'1'}});
const hour=3600000;
function open(file,key,label){
  const data=readFileSync(file);
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  cipher.setAAD(Buffer.from(label));
  cipher.setAuthTag(data.subarray(12,28));
  return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]);
}
export function restore(file,key,destination){
  const clear=open(file,key,file.split('/').at(-1));
  mkdirSync(destination,{mode:0o700});
  tar(['-xf','-','-C',destination],clear);
  return hash(clear);
}
export function snapshot(root,key,kind,source,now=Date.now()){
  if(!['database','media','config'].includes(kind)) throw Error('Unknown stream');
  if(existsSync(join(source,'postmaster.pid'))) throw Error('Use a stopped snapshot');
  if(resolve(root).startsWith(resolve(source)+'/') || resolve(root)===resolve(source)) throw Error('Separate archive destination required');
  const age=kind==='database'?hour:24*hour;
  const label=kind+'-'+Math.floor(now/age)*age+'.gcm';
  mkdirSync(root,{recursive:true,mode:0o700});
  const file=join(root,label);
  if(!existsSync(file)){
    const plain=tar(['-cf','-','-C',source,'.']);
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(label));
    const payload=Buffer.concat([cipher.update(plain),cipher.final()]);
    const tmp=file+'.'+randomBytes(6).toString('hex');
    writeFileSync(tmp,Buffer.concat([iv,cipher.getAuthTag(),payload]),{mode:0o600,flag:'wx'});
    if(hash(open(tmp,key,label))!==hash(plain)) throw Error('Verification failed');
    renameSync(tmp,file);
  } else open(file,key,label);
  // Keep recent hourly copies, then the newest copy for each day and month.
  const days=new Set(),months=new Set();
  for(const name of readdirSync(root).sort().reverse()){
    if(!new RegExp('^'+kind+'-[0-9]{13}\\.gcm$').test(name)) continue;
    const stamp=Number(name.slice(-17,-4));
    const day=new Date(stamp).toISOString().slice(0,10),month=day.slice(0,7);
    if(now-stamp>=24*hour && (days.has(day)||days.size>=30) && (months.has(month)||months.size>=12))
      rmSync(join(root,name));
    days.add(day);
    months.add(month);
  }
  return file;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,keyPath,root,database,media,config]=process.argv;
  if(!config || (statSync(keyPath).mode&0o077)) throw Error('Supply private 32-byte key file, archive, database, media and config directories');
  const key=readFileSync(keyPath);
  for(const [kind,source] of Object.entries({database,media,config})){
    if(resolve(keyPath).startsWith(resolve(source)+'/') || resolve(keyPath).startsWith(resolve(root)+'/')) throw Error('Keep key separate');
    snapshot(root,key,kind,source);
  }
  writeFileSync(join(root,'verified.json'),JSON.stringify({verified:Date.now()}),{mode:0o600});
}
