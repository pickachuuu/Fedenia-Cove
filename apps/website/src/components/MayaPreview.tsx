import { useRef, useState } from 'react';
import { money } from '../lib/room-details';
import { createPortal } from 'react-dom';
import StaySummary from './StaySummary';
import type { Trip } from './Checkout';
import '../styles/maya-preview.css';

const methods = [
  { name: 'Maya Wallet', detail: 'Approve in the Maya app', icon: 'M3 6h16v13H3z M3 6l13-3v3 M21 10h-6v5h6z' },
  { name: 'QR Ph', detail: 'Scan with a banking or wallet app', icon: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h4 M14 20h2 M21 21h-1' },
  { name: 'Credit or debit card', detail: 'Visa or Mastercard', icon: 'M2 5h20v14H2z M2 9h20 M6 15h4' },
];

// Decorative pattern only. It encodes no payment request.
function SampleCode() {
  return <svg className="sample-code" viewBox="-2 -2 29 29" aria-label="Sample QR pattern" role="img">
    <defs><pattern id="sample-tiles" width="7" height="7" patternUnits="userSpaceOnUse">
      <path d="M0 0h3v1H0zM4 0h1v3H4zM1 2h2v2H1zM5 3h2v1H5zM0 5h1v2H0zM2 5h4v1H2zM3 6h1v1H3z"/>
    </pattern></defs>
    <rect width="25" height="25" fill="url(#sample-tiles)" />
    {[[0,0],[18,0],[0,18]].map(([x,y]) => <g key={x+'-'+y} transform={`translate(${x} ${y})`}>
      <rect width="7" height="7" stroke="white" strokeWidth="2" paintOrder="stroke" />
      <rect x="1" y="1" width="5" height="5" fill="white" />
      <rect x="2" y="2" width="3" height="3" />
    </g>)}
    <rect x="6" y="10" width="13" height="5" fill="white" />
    <text x="12.5" y="13.5" textAnchor="middle" fontSize="3" fontWeight="700">DEMO</text>
  </svg>;
}

export default function MayaPreview({amount, trip}: {amount: number; trip: Trip}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState(1);
  const [result, setResult] = useState<'ready'|'paid'|'declined'>('ready');
  const [open, setOpen] = useState(false);
  const paid = result === 'paid';
  const close = () => dialog.current?.close();

  return <>
    <button type="button" className="checkout-back preview-launch" onClick={() => {
      setResult('ready');
      setMethod(1);
      setOpen(true);
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    }}>Preview payment options</button>
    {createPortal(<dialog className="payment-preview" aria-labelledby="payment-title" ref={dialog} onClose={() => setOpen(false)}>
      {open && <>
        <div className="preview-banner">
          <div className="row">
            <span className="brand"><img src="/brand/working-logo/emblem.svg" alt="" width="38" />Fedenia Cove</span>
            <button type="button" aria-label="Close payment preview" onClick={close}>×</button>
          </div>
        </div>
        <div className="checkout preview-body">
          <section>
            <h2 id="payment-title" aria-live="polite">{paid ? 'Payment simulated' : 'Choose how to pay'}</h2>
            <p className="preview-note">Preview only · No charge or reservation will be made.</p>
            {paid ? <p className="checkout-contact">✓ {money(amount)} via {methods[method].name}</p> : <>
              <fieldset className="preview-methods">
                <legend className="sr-only">Payment method</legend>
                {methods.map(({name, icon}, index) => <label key={name}>
                  <input type="radio" name="preview-method" checked={index === method}
                    onChange={() => { setMethod(index); setResult('ready'); }} />
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
                  {name}
                </label>)}
              </fieldset>
              <div className="preview-instructions">
                {method === 1 && <SampleCode />}
                {method === 0 && <img src="/brand/working-logo/emblem.svg" width="64" alt="" />}
                <div>
                  <strong>{methods[method].detail}</strong>
                  {method === 1 && <p>A live code would appear here for your {money(amount)} payment.</p>}
                  {method === 0 && <p>You’d open Maya to approve {money(amount)}, then return to Fedenia Cove.</p>}
                  {method === 2 && <p>Demo card ending in 4242 · No card details needed.</p>}
                </div>
              </div>
              {result === 'declined' && <p className="warning" role="alert">Simulated decline. Try again or choose another method.</p>}
              <button type="button" className="checkout-primary" onClick={() => {
                setResult('paid');
                dialog.current?.scrollTo(0, 0);
              }}>Simulate payment of {money(amount)}</button>
            </>}
            <div className="preview-actions">
              <button type="button" className="checkout-back" onClick={close}>← Back to booking</button>
              {!paid && <button type="button" className="checkout-back" onClick={() => setResult('declined')}>Simulate decline</button>}
            </div>
          </section>
          <StaySummary trip={trip} due={amount} finished={paid} />
        </div>
      </>}
    </dialog>, document.querySelector('main')!)}
  </>;
}
