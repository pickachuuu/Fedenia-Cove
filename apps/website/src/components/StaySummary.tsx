import { VisitDates } from './DayVisit';
import type { BookingPart, Trip } from './Checkout';
import { money, time, tripDate } from '../lib/room-details';
import { useAvailability } from './useAvailability';

const date = (day:string) => new Date(day).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});

function SummaryPart({trip, mixed}: {trip: BookingPart; mixed: boolean}) {
  const { options } = useAvailability(trip.arrival, trip.departure, !trip.thumbnails);
  return <>
      {mixed && <p className="part-heading row">
        <strong>{trip.visit ? 'Day visit' : 'Overnight stay'} · {trip.guests} {trip.guests==='1'?'guest':'guests'}</strong>
        <b>{money(trip.total)}</b>
      </p>}
      {trip.visit ? <VisitDates date={tripDate(trip.arrival)} {...trip.visit} /> : <div className="stay-dates">
        <p>Check-in<strong>{tripDate(trip.arrival)}</strong>{time(trip.lines[0].start)}</p><span>→</span>
        <p>Check-out<strong>{tripDate(trip.departure)}</strong>{time(trip.lines[0].end)}</p>
      </div>}
      <div className="lines">{trip.lines.map(line => {
        const photo = trip.thumbnails?.[line.id] ?? options?.find(room => room.id === line.id)?.photos[0]?.thumbnail;
        return <p key={line.id} className="row">
          {photo && <img loading="lazy" key={photo} src={photo} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
          <span>{line.quantity} × {line.name}{!trip.visit && line.prices?.map(night => <small key={night.date}><br />{date(night.date)} · {money(night.price * line.quantity)}</small>)}</span>
          <b>{money(line.subtotal)}</b>
        </p>;
      })}</div>
      {trip.adjustments?.map((item,i)=><p key={i} className="part-adjustment row">{item.label}<b>{money(item.total)}</b></p>)}
    </>;
}

export default function StaySummary({trip, due, finished = false}: {trip: Trip; due?: number; finished?: boolean}) {
  const total = trip.total + (trip.dayVisit?.total ?? 0);
  return <aside aria-label="Booking summary">
      <div className="folio-cover">
        <h2>{trip.dayVisit ? 'Your trip' : trip.visit ? 'Your visit' : 'Your stay'}</h2>
        <p>{trip.dayVisit ? 'Stay & day visit' : trip.guests + (trip.guests === '1' ? ' guest' : ' guests')}</p>
      </div>
      <SummaryPart trip={trip} mixed={!!trip.dayVisit} />
      {trip.dayVisit && <SummaryPart trip={trip.dayVisit} mixed />}
      <div className="folio-slip">
        <p className="row total">{trip.dayVisit ? 'Booking total' : trip.visit ? 'Visit total' : 'Stay total'} <span>{money(total)}</span></p>
        {due !== undefined && <>
        <p className="row">{finished?'Paid (demo)':'Due now'} <b>{money(due)}</b></p>
        <p className="row">Balance on arrival <span>{money(total-due)}</span></p>
        </>}
      </div>
    </aside>;
}
