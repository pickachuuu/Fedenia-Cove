import { useState } from 'react';
import { time } from '../lib/room-details';

type Hours = { start: number; end: number };

export function VisitDates({ date, start, end }: Hours & { date: string }) {
  return <div className="stay-dates visit-dates">
    <p>Visit date<strong>{date}</strong></p>
    <p>Visit hours<strong>{time(start)} – {time(end)}</strong></p>
  </div>;
}

export function ExpectedArrival({ start, end, value, change }: Hours & {
  value?: number; change(minutes?: number): void;
}) {
  const times = new Set<number>();
  for (let m = start; m < end; m += 30) times.add(m);
  if (value !== undefined) times.add(value);
  return <label className="arrival-estimate">
    Expected arrival (optional)
    <select value={value ?? ''} onChange={e => change(e.target.value ? Number(e.target.value) : undefined)}>
      <option value="">Unspecified</option>
      {[...times].sort((a,b) => a-b).map(m => <option key={m} value={m}>{time(m)}</option>)}
    </select>
    <small>Your visit is reserved from {time(start)} to {time(end)}. Arrive anytime within these hours.</small>
  </label>;
}

export function EditArrival({ start, end, saved, pending, save }: Hours & {
  saved?: number; pending: boolean; save(minutes?: number): void;
}) {
  const [value, change] = useState(saved);
  return <div className="edit-arrival">
    <ExpectedArrival start={start} end={end} value={value} change={change} />
    {value !== saved && <button type="button" disabled={pending} onClick={() => save(value)}>Save expected arrival</button>}
  </div>;
}
