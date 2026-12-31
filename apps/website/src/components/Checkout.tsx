import type { Summary } from '../../../../supabase/functions/_shared/demo/requests';
import {hosted,checkoutRequest} from '../lib/checkout-api';
import MayaPreview from './MayaPreview';
import { useEffect, useRef, useState } from 'react';
import { ExpectedArrival } from './DayVisit';
import { money, time, tripDate } from '../lib/room-details';
import type { Search, NightPrice } from '../lib/booking-preview';
import StaySummary from './StaySummary';

export type BookingPart = Search & Pick<Summary, 'selection'|'adjustments'> & {
  total: number; deposit: number; terms?: string; version?: number; depositPercent?: number;
  thumbnails?: Record<string, string | undefined>;
  lines: { prices?: NightPrice[]; id: string; name: string; nightly: number; start: number; end: number; quantity: number; subtotal: number }[];
};
export type Trip = BookingPart & { dayVisit?: BookingPart };
type Receipt = { checkoutUrl?:string;verifying?:boolean; paymentReview?: { amount:number; closed:boolean }; visitReference?:string; status:'pending'|'confirmed'|'expired'|'cancelled'; reference:string; paid:number;
  total:number; deposit:number; holdUntil?:string };
type Plan = 'deposit' | 'full';
export type CheckoutDraft = {
  guest: { name: string; email: string; phone: string };
  plan: Plan;
  visitDate?: string;
  arrival?: number;
};
type Session = { token:string; trip:Trip; plan:Plan };
const key = hosted ? 'fedenia-paymongo-test' : 'fedenia-checkout';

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
    if (value) sessionStorage.setItem(key,JSON.stringify({...value, trip:{...value.trip, thumbnails:undefined,
      dayVisit:value.trip.dayVisit && {...value.trip.dayVisit, thumbnails:undefined}}}));
    else sessionStorage.removeItem(key);
  } catch { /* The current checkout still works without storage. */ }
}

function holdDetails(part: BookingPart, expectedArrivalMinutes?: number) {
  return {
    visit:part.visit, selection:part.selection, version:part.version, arrival:part.arrival,
    departure:part.departure, partySize:Number(part.guests), total:part.total, deposit:part.deposit,
    expectedArrivalMinutes:part.visit ? expectedArrivalMinutes : undefined,
    lines:part.lines.map(({id,nightly,start,end,quantity}) => ({id,nightly,start,end,quantity})),
  };
}

export default function Checkout({trip,close,draft}: {trip:Trip;draft?:CheckoutDraft;close(next?: CheckoutDraft):void}) {
  const visit = trip.dayVisit?.visit ?? trip.visit;
  const total = trip.total + (trip.dayVisit?.total ?? 0);
  const deposit = trip.deposit + (trip.dayVisit?.deposit ?? 0);
  const [previous] = useState(session);
  const [token] = useState(() => previous?.token ?? crypto.randomUUID());
  const visitDate = visit ? (trip.dayVisit ?? trip).arrival : undefined;
  const [expectedArrivalMinutes, setArrival] = useState<number | undefined>(() =>
    visit && draft?.visitDate === visitDate && draft?.arrival != null && draft.arrival >= visit.start && draft.arrival < visit.end
      ? draft.arrival : undefined);
  const [guest,setGuest] = useState(draft?.guest ?? {name:'',email:'',phone:''});
  const [plan,setPlan] = useState<Plan>(previous?.plan ?? (deposit === total ? 'full' : draft?.plan ?? 'deposit'));
  const [step,setStep] = useState<'details'|'review'|'payment'|'receipt'|'ended'|'recover'>(previous ? 'recover' : 'details');
  const [receipt,setReceipt] = useState<Receipt>();
  const [error,setError] = useState('');
  const [pending,setPending] = useState(false);
  const [now,setNow] = useState(Date.now);
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const amount = plan === 'full' ? total : deposit;
  const seconds = receipt?.holdUntil ? Math.max(0,Math.ceil((Date.parse(receipt.holdUntil)-now)/1000)) : 0;
  const returned = hosted && new URLSearchParams(location.search).get('payment') === 'return';
  const verifying = hosted && (returned || receipt?.verifying || !receipt?.checkoutUrl);
  const finished = step === 'receipt';
  const due = finished ? receipt!.paid : amount;

  useEffect(() => {
    title.current?.focus({preventScroll:true});
    const target = (step === 'review' || step === 'payment') ? title.current?.closest('.checkout') : title.current;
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
      action,token,guest,accepted:true,...(hosted && {plan}),...holdDetails(trip, expectedArrivalMinutes),
      dayVisit:trip.dayVisit && holdDetails(trip.dayVisit, expectedArrivalMinutes),
    } : action === 'pay' ? { action,token,amount,currency:'PHP',plan,outcome } : {action,token};
    try {
      if (action === 'hold') {
        remember({trip,token,plan});
        if (hosted && amount > 0 && session()?.token !== token) {
          setError('Enable browser storage so we can recover your booking after payment. No rooms were held.');
          return;
        }
      }
      const response = await checkoutRequest(body);
      const data = await response.json();
      if (!response.ok) {
        if (response.status >= 500 || response.status===429) throw Error();
        if (action === 'hold') remember(null);
        if (action === 'status' || (action === 'pay' && outcome !== 'declined')) setStep('ended');
        setError(data.error);
        return;
      }
      setReceipt(data);
      setNow(Date.now());
      if (data.paymentReview) {
        setStep('ended');
      } else if (hosted && data.verifying) {
        setStep('payment');
      } else if (data.status === 'confirmed') {
        setStep('receipt');
        try { sessionStorage.removeItem('guest-stay'); } catch { /* Storage optional. */ }
      } else if (data.status === 'pending') {
        setStep('payment');
        if (hosted && action==='hold' && data.checkoutUrl && session()?.token===token) location.assign(data.checkoutUrl);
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
    if (hosted && step==='payment' && !pending) {
      const timer=window.setTimeout(()=>void send('status'), verifying ? 4000 : 12000);
      return ()=>window.clearTimeout(timer);
    }
    if (step === 'payment' && seconds === 0 && !pending && receipt?.holdUntil && Date.now() >= Date.parse(receipt.holdUntil)) void send('status');
  },[step,hosted ? verifying : seconds,pending,error,receipt]);

  const labels = {details:'Guest details',review:trip.dayVisit ? 'Review your booking' : trip.visit ? 'Review your visit' : 'Review your stay',payment:hosted ? (verifying?'Checking payment':'Secure payment') : 'Demo payment',
    receipt:hosted?'Test booking confirmed':'Demo booking confirmed',ended:receipt?.paymentReview ? (receipt.paymentReview.closed ? 'Payment review closed' : 'Payment under review') : 'Booking hold ended',recover:'Check booking status'};
  const terms = [...new Set([trip.terms, trip.dayVisit?.terms].flatMap(text => text?.split(/(?<=\.)\s+/) ?? []))].join(' ');
  const references = receipt?.visitReference ? <>
    <p>Overnight stay <strong>{receipt.reference}</strong></p>
    <p>Day visit <strong>{receipt.visitReference}</strong></p>
  </> : <p>Booking reference <strong>{receipt?.reference}</strong></p>;
  return <div className="layout checkout" data-step={step}>
    <section>
      <div className="row checkout-heading">
        <h2 ref={title} tabIndex={-1}>{labels[step]}</h2>
        {(step === 'details' || step === 'review') && <button className="group-action" disabled={pending}
          onClick={() => close({ guest, plan, visitDate, arrival: expectedArrivalMinutes })}>Edit trip</button>}
      </div>
      {!finished && <p className="notice">{hosted?'PayMongo test mode · Use test payment details only.':'Shared demo · Use fictional details only. No money will be charged.'}</p>}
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
        {trip.dayVisit && <p className="visit-arrival-note">Day visit · {tripDate(trip.dayVisit.arrival)}</p>}
        {visit && <ExpectedArrival {...visit} value={expectedArrivalMinutes} change={setArrival} />}
        <fieldset>
          <legend>How much would you like to pay?</legend>
          {(['deposit','full'] as const).filter(option => option === 'full' || deposit < total).map(option => <label className="payment-option" key={option}>
            <input type="radio" name="plan" checked={plan===option} onChange={()=>setPlan(option)} />
            <span>{option==='deposit' ? (trip.depositPercent ?? 50) + '% deposit' : 'Pay in full'}</span>
            <b>{money(option==='deposit'?deposit:total)}</b>
          </label>)}
        </fieldset>
        <button className="checkout-primary">Review booking →</button>
      </form>}
      {step === 'review' && <form onSubmit={event=>{event.preventDefault(); void send('hold');}}>
        <div className="checkout-contact"><strong>{guest.name}</strong><p>{guest.email} · {guest.phone}</p></div>
        {expectedArrivalMinutes !== undefined && <p>{trip.dayVisit ? 'Day visit arrival' : 'Expected arrival'} · {time(expectedArrivalMinutes)}</p>}
        <p>Continue to hold your {trip.dayVisit ? 'stay and day visit' : trip.visit ? 'visit' : 'rooms'} for up to 10 minutes. {plan==='deposit' ? 'The remaining balance is due on arrival.' : 'You selected payment in full.'}</p>
        {trip.dayVisit && <p>One payment covers both reservations. Each has its own reference for changes and cancellations.</p>}
        {hosted ? <p>Pay {money(amount)} through PayMongo. Test confirmations go to the configured test inbox. This does not reserve an actual stay.</p>
          : <p>We’ll send {trip.dayVisit ? 'two test confirmations' : 'a test confirmation'} to the email above. This does not reserve an actual stay.</p>}
        {terms && <p className="checkout-terms">{terms}</p>}
        <label className="accept"><input type="checkbox" required /> I understand and agree to these demo terms.</label>
        <button className="checkout-primary" disabled={pending}>{pending?'Checking availability…':hosted?'Continue to secure payment →':'Continue to payment →'}</button>
        {!hosted && !pending && <MayaPreview trip={trip} amount={amount} />}
        <button type="button" disabled={pending} className="checkout-back" onClick={()=>{setStep('details');setError('');}}>Edit guest or payment</button>
      </form>}
      {step === 'payment' && <>
        {references}
        {hosted && verifying ? <div role="status">
          <p>We’re checking the result with PayMongo. Please don’t pay again. You can safely refresh this page.</p>
        </div> : <>
        <p>Rooms held for {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p>
        {hosted ? <button className="checkout-primary" disabled={pending||!seconds||!receipt?.checkoutUrl}
          onClick={()=>location.assign(receipt!.checkoutUrl!)}>Resume PayMongo checkout · {money(amount)}</button> : <>
        <button className="checkout-primary" disabled={pending||!seconds} onClick={()=>send('pay')}>
          {pending?'Checking booking…':'Simulate payment of '+money(amount)}</button>
        <button className="checkout-back" disabled={pending||!seconds} onClick={()=>send('pay','declined')}>Test declined payment</button></>}
        <button className="checkout-back" disabled={pending} onClick={()=>send('cancel')}>Cancel and release rooms</button>
        </>}
      </>}
      {step === 'recover' && <button className="checkout-primary" disabled={pending} onClick={()=>send('status')}>
        {pending?'Checking…':'Check booking status'}</button>}
      {finished && <>
        {references}
        {hosted ? <p>Test booking credit {money(due)}. Remaining balance {money(Math.max(0,receipt!.total-due))}. No money was charged.</p> :
        <p>Your simulated payment of {money(due)} was recorded. No money was charged. Check your booking email for the test confirmation.</p>}
        <a href="/manage-booking/" className="checkout-back">Manage Booking</a>
        <button className="checkout-primary" onClick={leave}>Plan another stay</button>
      </>}
      {step === 'ended' && receipt?.paymentReview && <div role="status">
        {references}
        {hosted ? <p>We received a test payment that needs staff review. Please don’t pay again.</p> :
        <p>The hold ended before your simulated payment of {money(receipt.paymentReview.amount)} arrived.
          Your booking was not confirmed. Please do not pay again.</p>}
        <p>{receipt.paymentReview.closed ? 'The resort completed its review. Contact the front desk with your reference for the outcome.'
          : 'The resort will review the payment. Keep your booking reference for follow-up.'}</p>
      </div>}
      {error && <p className="warning" role="alert">{error}</p>}
      {(step === 'ended' || (step === 'recover' && error)) && <button className="checkout-back" disabled={pending} onClick={leave}>← Back to rooms</button>}
    </section>
    <StaySummary trip={trip} due={step === 'ended' || step === 'recover' ? undefined : due} finished={finished} />
  </div>;
}
