import type { Summary } from '../../../../supabase/functions/_shared/demo/requests';
import MayaPreview from './MayaPreview';
import { useEffect, useRef, useState } from 'react';
import { ExpectedArrival } from './DayVisit';
import { money, time } from '../lib/room-details';
import type { Search, NightPrice } from '../lib/booking-preview';
import StaySummary from './StaySummary';

export type Trip = Search & Pick<Summary, 'selection'|'adjustments'> & {
  total: number; deposit: number; terms?: string; version?: number; depositPercent?: number;
  thumbnails?: Record<string, string | undefined>;
  lines: { prices?: NightPrice[]; id: string; name: string; nightly: number; start: number; end: number; quantity: number; subtotal: number }[];
};
type Receipt = { status:'pending'|'confirmed'|'expired'|'cancelled'; reference:string; paid:number;
  total:number; deposit:number; holdUntil?:string };
type Plan = 'deposit' | 'full';
type Session = { token:string; trip:Trip; plan:Plan };
const key = 'fedenia-checkout';

function session(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { return null; }
}
export function resumeCheckout() {
  const saved = session();
  return saved?.token && saved.trip?.lines?.length ? saved.trip : null;
}
function remember(value: Session | null) {
  try {
    // Signed photo URLs expire. Recover them from the catalog when resuming.
    if (value) sessionStorage.setItem(key,JSON.stringify({...value, trip:{...value.trip, thumbnails:undefined}}));
    else sessionStorage.removeItem(key);
  } catch { /* The current checkout still works without storage. */ }
}

export default function Checkout({trip,close}: {trip:Trip;close():void}) {
  const [previous] = useState(session);
  const [token] = useState(() => previous?.token ?? crypto.randomUUID());
  const [expectedArrivalMinutes, setArrival] = useState<number>();
  const [guest,setGuest] = useState({name:'',email:'',phone:''});
  const [plan,setPlan] = useState<Plan>(previous?.plan ?? (trip.deposit === trip.total ? 'full' : 'deposit'));
  const [step,setStep] = useState<'details'|'review'|'payment'|'receipt'|'ended'|'recover'>(previous ? 'recover' : 'details');
  const [receipt,setReceipt] = useState<Receipt>();
  const [error,setError] = useState('');
  const [pending,setPending] = useState(false);
  const [now,setNow] = useState(Date.now);
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const amount = plan === 'full' ? trip.total : trip.deposit;
  const seconds = receipt?.holdUntil ? Math.max(0,Math.ceil((Date.parse(receipt.holdUntil)-now)/1000)) : 0;
  const finished = step === 'receipt';
  const due = finished ? receipt!.paid : amount;

  useEffect(() => {
    title.current?.focus({preventScroll:true});
    const target = step === 'review' ? title.current?.closest('.checkout') : title.current;
    target?.scrollIntoView({block:'start'});
  },[step]);

  function leave() {
    remember(null);
    close();
    window.scrollTo(0,0);
  }

  async function send(action:'hold'|'pay'|'cancel'|'status',outcome='success') {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    const body = action === 'hold' ? {
      action,token,guest,expectedArrivalMinutes,visit:trip.visit,selection:trip.selection,version:trip.version,accepted:true,arrival:trip.arrival,departure:trip.departure,partySize:Number(trip.guests),
      total:trip.total,deposit:trip.deposit,
      lines:trip.lines.map(({id,nightly,start,end,quantity}) => ({id,nightly,start,end,quantity})),
    } : action === 'pay' ? { action,token,amount,currency:'PHP',plan,outcome } : {action,token};
    if (action === 'hold') remember({trip,token,plan});
    try {
      const response = await fetch('/api/demo-checkout',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
      const data = await response.json();
      if (!response.ok) {
        if (response.status >= 500) throw Error();
        if (action === 'hold') remember(null);
        if (action === 'status' || (action === 'pay' && outcome !== 'declined')) setStep('ended');
        setError(data.error);
        return;
      }
      setReceipt(data);
      setNow(Date.now());
      if (data.status === 'confirmed') {
        setStep('receipt');
        try { sessionStorage.removeItem('guest-stay'); } catch { /* Storage optional. */ }
      } else if (data.status === 'pending') {
        setStep('payment');
      } else if (action === 'cancel' && data.status === 'cancelled') {
        leave();
      } else {
        setStep('ended');
      }
    } catch {
      setError('We couldn’t verify the result. Check the booking status before trying again.');
      setStep('recover');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  useEffect(() => {
    if (previous) void send('status');
  },[previous]);
  useEffect(() => {
    if (step !== 'payment') return;
    const timer = window.setInterval(() => setNow(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[step]);
  useEffect(() => {
    if (step === 'payment' && seconds === 0 && !pending && receipt?.holdUntil && Date.now() >= Date.parse(receipt.holdUntil)) void send('status');
  },[step,seconds,pending,error]);

  const labels = {details:'Guest details',review:trip.visit ? 'Review your visit' : 'Review your stay',payment:'Demo payment',
    receipt:'Demo booking confirmed',ended:'Booking hold ended',recover:'Check booking status'};
  return <div className="layout checkout" data-step={step}>
    <section>
      <h2 ref={title} tabIndex={-1}>{labels[step]}</h2>
      {!finished && <p className="notice">Shared demo · Use fictional details only. No money will be charged.</p>}
      {step === 'details' && <form autoComplete="off" onSubmit={event => {
        event.preventDefault();
        if (!guest.name.trim() || !/^\+?[\d ()-]{7,24}$/.test(guest.phone.trim()) || guest.phone.replace(/\D/g,'').length < 7) {
          setError('Enter a name and a phone number with at least seven digits.'); return;
        }
        setError(''); setStep('review');
      }}>
        <label>Full name<input required maxLength={100} placeholder="Alex Reyes" value={guest.name}
          onChange={e=>setGuest({...guest,name:e.target.value})} /></label>
        <label>Email address<input required type="email" maxLength={254} placeholder="alex@example.test" value={guest.email}
          onChange={e=>setGuest({...guest,email:e.target.value})} /></label>
        <label>Phone number<input required type="tel" maxLength={24} placeholder="0900 000 0000"
          value={guest.phone} onChange={e=>setGuest({...guest,phone:e.target.value})} /></label>
        {trip.visit && <ExpectedArrival {...trip.visit} value={expectedArrivalMinutes} change={setArrival} />}
        <fieldset>
          <legend>How much would you like to pay?</legend>
          {(['deposit','full'] as const).filter(option => option === 'full' || trip.deposit < trip.total).map(option => <label className="payment-option" key={option}>
            <input type="radio" name="plan" checked={plan===option} onChange={()=>setPlan(option)} />
            <span>{option==='deposit' ? (trip.depositPercent ?? 50) + '% deposit' : 'Pay in full'}</span>
            <b>{money(option==='deposit'?trip.deposit:trip.total)}</b>
          </label>)}
        </fieldset>
        <button className="checkout-primary">Review booking →</button>
      </form>}
      {step === 'review' && <form onSubmit={event=>{event.preventDefault(); void send('hold');}}>
        <div className="checkout-contact"><strong>{guest.name}</strong><p>{guest.email} · {guest.phone}</p></div>
        {expectedArrivalMinutes !== undefined && <p>Expected arrival · {time(expectedArrivalMinutes)}</p>}
        <p>Continue to hold your {trip.visit ? 'visit' : 'rooms'} for 10 minutes. {plan==='deposit' ? 'The remaining balance is due on arrival.' : 'You selected payment in full.'}</p>
        <p>We’ll send a test confirmation to the email above. This does not reserve an actual stay. {trip.terms}</p>
        <label className="accept"><input type="checkbox" required /> I understand and agree to these demo terms.</label>
        <button className="checkout-primary" disabled={pending}>{pending?'Checking availability…':'Continue to payment →'}</button>
        {!pending && <MayaPreview trip={trip} amount={amount} />}
        <button type="button" disabled={pending} className="checkout-back" onClick={()=>{setStep('details');setError('');}}>Edit guest or payment</button>
      </form>}
      {step === 'payment' && <>
        <p>Booking reference <strong>{receipt?.reference}</strong></p>
        <p>Rooms held for {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p>
        <button className="checkout-primary" disabled={pending||!seconds} onClick={()=>send('pay')}>
          {pending?'Checking booking…':'Simulate payment of '+money(amount)}</button>
        <button className="checkout-back" disabled={pending||!seconds} onClick={()=>send('pay','declined')}>Test declined payment</button>
        <button className="checkout-back" disabled={pending} onClick={()=>send('cancel')}>Cancel and release rooms</button>
      </>}
      {step === 'recover' && <button className="checkout-primary" disabled={pending} onClick={()=>send('status')}>
        {pending?'Checking…':'Check booking status'}</button>}
      {finished && <>
        <p>Booking reference <strong>{receipt?.reference}</strong></p>
        <p>Your simulated payment of {money(due)} was recorded. No money was charged. Check your booking email for the test confirmation.</p>
        <a href="/manage-booking/" className="checkout-back">Manage Booking</a>
        <button className="checkout-primary" onClick={leave}>Plan another stay</button>
      </>}
      {error && <p className="warning" role="alert">{error}</p>}
      {(['details','review','ended'].includes(step) || (step === 'recover' && error)) && <button className="checkout-back" disabled={pending} onClick={leave}>← Back to rooms</button>}
    </section>
    <StaySummary trip={trip} due={step === 'ended' || step === 'recover' ? undefined : due} finished={finished} />
  </div>;
}
