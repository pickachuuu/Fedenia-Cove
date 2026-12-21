'use client';

import { Button } from '@heroui/react/button';
import type { manifest } from '../../../../../supabase/functions/_shared/demo/manifest';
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
