import { VisitDates } from './DayVisit';
import type { Trip } from './Checkout';
import { money, time } from '../lib/room-details';
import { useAvailability } from './useAvailability';

const date = (day:string) => new Date(day).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});

export default function StaySummary({trip, due, finished = false}: {trip: Trip; due?: number; finished?: boolean}) {
  const { options } = useAvailability(trip.arrival, trip.departure, !trip.thumbnails);
  return <aside aria-label="Booking summary">
      <div className="folio-cover"><h2>{trip.visit ? 'Your visit' : 'Your stay'}</h2><p>{trip.guests} {trip.guests==='1'?'guest':'guests'}</p></div>
      {trip.visit ? <VisitDates date={date(trip.arrival)} {...trip.visit} /> : <div className="stay-dates">
        <p>Check-in<strong>{date(trip.arrival)}</strong>{time(trip.lines[0].start)}</p><span>→</span>
        <p>Check-out<strong>{date(trip.departure)}</strong>{time(trip.lines[0].end)}</p>
      </div>}
      <div className="lines">{trip.lines.map(line => {
        const photo = trip.thumbnails?.[line.id] ?? options?.find(room => room.id === line.id)?.photos[0]?.thumbnail;
        return <p key={line.id} className="row">
          {photo && <img loading="lazy" key={photo} src={photo} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
          <span>{line.quantity} × {line.name}{!trip.visit && line.prices?.map(night => <small key={night.date}><br />{date(night.date)} · {money(night.price * line.quantity)}</small>)}</span>
          <b>{money(line.subtotal)}</b>
        </p>;
      })}</div>
      <div className="folio-slip">
        {trip.adjustments?.map((item,i)=><p key={i} className="row">{item.label}<b>{money(item.total)}</b></p>)}
        <p className="row total">{trip.visit ? 'Visit total' : 'Stay total'} <span>{money(trip.total)}</span></p>
        {due !== undefined && <>
        <p className="row">{finished?'Paid (demo)':'Due now'} <b>{money(due)}</b></p>
        <p className="row">Balance on arrival <span>{money(trip.total-due)}</span></p>
        </>}
      </div>
    </aside>;
}
