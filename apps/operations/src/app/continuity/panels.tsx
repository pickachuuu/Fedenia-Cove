'use client';

import { Button } from '@heroui/react/button';
import { useState } from 'react';
import type { manifest } from '../../../../../supabase/functions/_shared/demo/manifest';
import { control } from './action';
import styles from './panels.module.css';

const local=(iso:string)=>new Date(iso).toLocaleString('en-PH',{timeZone:'Asia/Manila',hour12:false});
export function Daily({sheet}:{sheet:ReturnType<typeof manifest>}) {
  const groups=['Arrivals','In-house','Departures','Blocked','Unassigned'];
  const pages=[...Array.from({length:Math.max(1,Math.ceil(sheet.rows.length/12))},(_,i)=>sheet.rows.slice(12*i,12*i+12)),null];
  return <main className={styles.surface}>
    <div className={styles.actions}><Button onPress={()=>window.print()}>Print daily list and log</Button></div>
    {pages.map((page,i)=><section key={i}>
      <small>CONFIDENTIAL · Fedenia Cove · Generated {local(sheet.generated)} Manila · Page {i+1} of {pages.length}</small>
      <h1>{page?'Daily operations':'Provisional inquiries and changes'} · {sheet.day}</h1>
      {page?<><p>{groups.map(group=>group+' '+sheet.rows.filter(r=>r.group===group).length).join(' · ')}</p>
        <table><thead><tr>{['List','Guest','Reference','Arrival','Departure','Room','Party','Status'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{page.map((r,j)=><tr key={j}><td>{r.group}</td><td>{r.name}</td><td>{r.reference}</td>
          <td>{r.arrival}</td><td>{r.departure}</td><td>{r.room}</td><td>{r.party||''}</td><td>{r.status}</td></tr>)}</tbody></table>
        {!page.length && <p>No confirmed stays or active blocks for this list.</p>}</>:
        <><p>Record inquiries only. No promises, payments or room assignments. Verify against live records after recovery.</p>
        <table><thead><tr>{['No.','Time','Name / reference','Request and dates','Staff','Verified by / time'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{Array.from({length:10},(_,j)=><tr key={j}><td>{j+1}</td><td/><td/><td/><td/><td/></tr>)}</tbody></table></>}
      <small>Keep under staff control. Reconcile before secure destruction. Never record card details.</small>
    </section>)}
  </main>;
}

type EventData={action:string;id?:string;phase?:string;state?:string;impact?:string;note?:string;verified?:boolean};
type HealthData={
  status:{state:string;paused:boolean;start?:string;end?:string};
  incidents:{id:string;detected:string;acknowledged?:string;resolved?:string;seconds:number;latest:EventData}[];
  incident?:EventData;backup?:EventData;
  events:{event:EventData;at:string;actor_id:string}[];
  review:{id:string;reference?:string;started:string;result:string;actor_id:string;action:string}[];
  mail:{id:string;reference:string;attempt_no:number;status:string;at:string;retry_at?:string;superseded:boolean}[];
};
export function Health({initial}:{initial:HealthData}){
  const [data,set]=useState(initial);
  const [busy,wait]=useState(false);
  const [feedback,say]=useState('');
  const [sync,stamp]=useState('');
  const active=data.incident?.phase!=='Resolved' ? data.incident:undefined;
  async function submit(command?:Record<string,unknown>){
    wait(true);
    try {
      if (command) await control(command);
      set(await control({action:'health'}));
      stamp(local(new Date().toISOString()));
      say('Updated');
    }catch {say('Unable to verify. Refresh before trying again. Check permissions and input.');}
    finally {wait(false);}
  }
  function record(action:string,fields:Record<string,unknown>){
    const note=window.prompt('Enter the verification result and action taken. Omit personal details.');
    if (note?.trim()) void submit({action,...fields,note});
  }
  const {status}=data;
  return <main className={styles.surface}>
    <h1>System health</h1>
    <p>Shared demo · {status.paused?'Scheduled maintenance':status.state} · {sync?'Synced '+sync+' Manila':'Snapshot at page load'}</p>
    <div role="status">{feedback}</div>
    <Button variant="outline" isDisabled={busy} onPress={()=>void submit()}>Refresh status</Button>
    <section><h2>Needs review · {data.review.length}</h2>
      {data.review.map(r=><div key={r.id}><p>{r.action} · {r.reference} · {r.result} · {local(r.started)} · Staff {r.actor_id}</p>
        <Button variant="outline" isDisabled={busy} onPress={()=>record('resolve',{id:r.id,actor:r.actor_id,result:r.result})}>
          {r.result==='pending'?'Close pending attempt after verification':'Record resolution'}</Button></div>)}
    </section>
    <section><h2>Email delivery history</h2>
      <p>Check unknown outcomes with the provider before taking action. Only scheduled retries may be advanced.</p>
      {data.mail.map(m=><div key={m.id}><p>{m.reference} · {m.status} · Attempt {m.attempt_no} · {local(m.at)} {m.superseded?'· Superseded':''}</p>
        {!m.superseded && m.retry_at && <Button isDisabled={busy} onPress={()=>void submit({action:'retry',id:m.id})}>Queue retry</Button>}
        <Button isDisabled={busy} variant="outline" onPress={()=>record('mailReview',{id:m.id})}>Log provider check</Button></div>)}
    </section>
    <section><h2>Maintenance · Manila time</h2>
      {status.start && status.end && <p>{local(status.start)} – {local(status.end)}</p>}
      <form onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const iso=(key:string)=>new Date(f.get(key)+'+08:00').toISOString();
        void submit({action:'schedule',start:iso('start'),end:iso('end')});
      }}>
        <label>From <input type="datetime-local" required name="start"/></label>
        <label>Until <input type="datetime-local" required name="end"/></label>
        <Button isDisabled={busy} type="submit">Set window</Button>
        <Button isDisabled={busy} variant="outline" onPress={()=>void submit({action:'cancel'})}>Clear window</Button>
      </form>
    </section>
    <section><h2>{active?'Update incident':'Open incident'}</h2>
      <form key={active?.id??'new'} onSubmit={e=>{
        e.preventDefault();
        const f=Object.fromEntries(new FormData(e.currentTarget));
        void submit({action:'incident',id:active?.id??crypto.randomUUID(),...f,cause:f.cause||undefined,prevention:f.prevention||undefined});
      }}>
        <label>Stage <select name="phase">{(active?['Acknowledged','Update','Resolved']:['Detected']).map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Service <select name="state">{['Degraded','Partial outage','Major outage','Recovering','Operational'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Impact <input required minLength={3} name="impact" defaultValue={active?.impact}/></label>
        <label>Response <input required minLength={3} name="step"/></label>
        <label>Cause <input name="cause"/></label><label>Prevention <input name="prevention"/></label>
        <Button isDisabled={busy} type="submit">Record event</Button>
      </form><p>To resolve, select Operational and include cause and prevention.</p>
    </section>
    <section><h2>Backup verification</h2><p>{data.backup?(data.backup.verified?'Verified · ':'Failed · ')+data.backup.note:'No verification recorded'}</p>
      {[true,false].map(verified=><Button key={String(verified)} isDisabled={busy} variant="outline" onPress={()=>record('backup',{verified})}>
        Log {verified?'successful':'failed'} drill</Button>)}
    </section>
    <section><h2>Incident history</h2>
      {data.incidents.map(row=><details key={row.id}>
        <summary>{local(row.detected)} · {row.latest.state} · {Math.ceil(row.seconds/60)} min</summary>
        <p>{row.id} · Acknowledged {row.acknowledged?local(row.acknowledged):'—'} · Resolved {row.resolved?local(row.resolved):'—'}</p>
        {Object.entries(row.latest).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}
      </details>)}</section>
    <section><h2>Recent history</h2>{data.events.map(({event,actor_id,at},i)=>
      <details key={i}><summary>{local(at)} · {event.action} {event.phase} {event.state}</summary>
        <p>Staff {actor_id}</p>{Object.entries(event).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}</details>)}</section>
  </main>;
}
