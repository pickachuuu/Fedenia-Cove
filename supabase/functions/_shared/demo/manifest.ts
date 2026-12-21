import { assignmentLabel, blockStart, blockEnd, localMinute, unitName } from './physical.ts';
import { begins, ends, dayMinute } from './rates.ts';
import type { Reservation, AccommodationType } from './preview-data.ts';

const time = (minute:number) => new Date(minute*60000).toISOString().slice(0,16).replace('T',' ');
export function manifest(day:string, rooms:AccommodationType[], bookings:Reservation[], now=Date.now()) {
  const start=dayMinute(day);
  const rows=bookings.flatMap(b=>{
    if (b.checkedOutAt || b.status!=='confirmed') return [];
    const arrival=begins(b), end=ends(b);
    const groups:string[]=[];
    if (b.checkedInAt) groups.push('In-house');
    if (!b.checkedInAt && b.arrival===day) groups.push('Arrivals');
    if (b.departure===day || (b.checkedInAt && end<start)) groups.push('Departures');
    if (!groups.length) return [];
    const units=b.units.map(u=>assignmentLabel(u,rooms) || 'Unassigned • '+u.name);
    if (!units.length || units.some(u=>u.startsWith('Unassigned'))) groups.push('Unassigned');
    return groups.map(group=>({group,name:b.guest.name,reference:b.reference,arrival:time(arrival),
      departure:time(end),room:units.join(', ') || 'Unassigned',party:b.partySize,
      status:b.checkedInAt ? (end<localMinute(now)?'Overdue':'In-house') : 'Confirmed'}));
  });
  for (const room of rooms) for (const block of room.blocks??[]) {
    if (blockStart(block)>=start+1440 || blockEnd(block)<=localMinute(now)) continue;
    rows.push({group:'Blocked',name:'',reference:'',arrival:time(blockStart(block)),departure:time(blockEnd(block)),
      room:unitName(room,block.unitId) ?? room.name+' × '+block.units,party:0,status:block.kind==='out'?'Out of service':'Maintenance'});
  }
  return {day,generated:new Date(now).toISOString(),rows:rows.sort((a,b)=>a.group.localeCompare(b.group) ||
    (a.group==='Departures'?a.departure.localeCompare(b.departure):a.arrival.localeCompare(b.arrival)))};
}
