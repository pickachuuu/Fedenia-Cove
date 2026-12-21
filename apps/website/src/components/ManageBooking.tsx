import { useEffect, useRef, useState } from 'react';
import type { Proposal, Summary, publicBooking } from '../../../../supabase/functions/_shared/demo/requests';
import { GuestExtras, guestAction } from './GuestExtras';
import { money, time } from '../lib/room-details';

type Booking = ReturnType<typeof publicBooking>;
const key = 'cove-management-session';
function Amounts({
  data: q,
  mode = 'current',
  refunded = 0,
}: {
  data: Summary;
  mode?: 'current' | 'closed' | 'history';
  refunded?: number;
}) {
  return (
    <>
      <p>
        {q.arrival} · {time(q.start ?? 840)} → {q.departure} · {time(q.end ?? 720)} · {q.partySize} guests
      </p>
      <p>{q.rooms.map((a) => a.quantity + ' × ' + a.name).join(', ')}</p>
      {q.charges?.map((c, i) => (
        <p key={i} className="row">
          <span>
            {c.date} · {c.quantity} × {c.name} {c.percent ? '(' + c.percent + '%)' : ''}
          </span>
          <b>{money(c.quantity * c.price * c.hours)}</b>
        </p>
      ))}
      {q.adjustments?.map((a, i) => (
        <p className="row" key={i}>
          {a.label}
          <b>{money(a.total)}</b>
        </p>
      ))}
      <p className="row amount">
        {mode === 'closed' ? 'Original total' : mode === 'history' ? 'Past quote' : 'Total'} <b>{money(q.total)}</b>
      </p>
      {mode === 'closed' && (
        <>
          <p>
            Payments received {money(q.paid + refunded)} · Refunded {money(refunded)} · Net paid {money(q.paid)}
          </p>
          <p>No deposit or balance is due.</p>
        </>
      )}
      {mode === 'current' && (
        <>
          <p>
            Paid {money(q.paid)} · Deposit required {money(q.deposit)} · Additional deposit due{' '}
            {money(Math.max(0, q.deposit - q.paid))}
          </p>
          <p>
            {q.paid > q.total ? 'Excess for manual review ' : 'Balance '}
            {money(Math.abs(q.total - q.paid))}
          </p>
          <small>{q.terms ?? 'Contact staff for the original terms.'}</small>
          {q.cutoffHours !== undefined && (
            <small>
              Cancellation cutoff ·{' '}
              {new Date(
                Date.parse(q.arrival + 'T00:00:00+08:00') + ((q.start ?? 840) - q.cutoffHours * 60) * 60000
              ).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}{' '}
              Manila time
            </small>
          )}
        </>
      )}
    </>
  );
}
export default function ManageBooking() {
  const [booking, setBooking] = useState<Booking>();
  const [mode, setMode] = useState<'modify' | 'cancel'>();
  const [draft, setDraft] = useState<Proposal>();
  const [preview, setPreview] = useState<Summary>();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const [link] = useState(() => location.hash.slice(1));
  const [verified, setVerified] = useState(false);
  const [session, setSession] = useState(() => sessionStorage.getItem(key));
  const b = booking;
  const current = b?.requests.find((q) => ['pending', 'reconfirm'].includes(q.status));
  function reset() {
    setMode(undefined);
    setPreview(undefined);
    setReason('');
    setDraft(undefined);
  }
  function exit() {
    sessionStorage.removeItem(key);
    setSession(null);
    setBooking(undefined);
    reset();
  }
  async function run(body: Record<string, unknown>) {
    if (pending) return;
    setPending(true);
    setNotice('');
    try {
      if (body.action === 'lookup') {
        await guestAction(body);
        setNotice(
          'If the details match a website reservation, a link will be sent to the demo inbox. It expires in 15 minutes.'
        );
      } else if (body.action === 'preview') {
        setPreview(await guestAction<Summary>({ ...body, token: session }));
      } else {
        let token = session;
        if (body.action === 'redeem') {
          token = (await guestAction<{ session: string }>({ action: 'redeem', token: link })).session;
          sessionStorage.setItem(key, token);
          setSession(token);
          setVerified(true);
          body = { action: 'view' };
        }
        const data = await guestAction<Booking>({ ...body, token });
        setBooking(data);
        reset();
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Please try again.';
      if (message.includes('expired')) {
        exit();
        setVerified(true);
      }
      setNotice(message);
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (link) {
      history.replaceState(history.state, '', location.pathname);
      exit();
    } else if (session) void run({ action: 'view' });
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      exit();
      setNotice('Please request a fresh link.');
    }, 1800000);
    return () => clearTimeout(timer);
  }, [session]);
  const update = (patch: Partial<Proposal>) => {
    setDraft({ ...draft!, ...patch });
    setPreview(undefined);
  };
  return (
    <div className="manage-booking">
      <small>Demo · Website reservations only. All email goes to the test inbox.</small>
      {!import.meta.env.DEV || !import.meta.env.DEV_CHECKOUT ? (
        <p>Guest access is available in the local booking demo.</p>
      ) : !b ? (
        link && !verified ? (
          <button disabled={pending} onClick={() => run({ action: 'redeem' })}>
            Open my reservation
          </button>
        ) : (
          <form
            className="guest-fields booking-lookup"
            onSubmit={(e) => {
              e.preventDefault();
              void run({ ...Object.fromEntries(new FormData(e.currentTarget)), action: 'lookup' });
            }}
          >
            <h2>Find your booking</h2>
            <label>
              Booking reference
              <input name="reference" required maxLength={128} />
            </label>
            <label>
              Booking email
              <input name="email" type="email" required />
            </label>
            <button disabled={pending}>Email my private link</button>
          </form>
        )
      ) : (
        <>
          <div className="actions">
            <button className="secondary" disabled={pending} onClick={() => run({ action: 'view' })}>
              Refresh
            </button>
            <button className="secondary" disabled={pending} onClick={exit}>
              Close booking
            </button>
          </div>
          <section>
            <h2>
              {b.reference} · {b.status}
            </h2>
            <Amounts
              data={b}
              mode={['cancelled', 'no_show', 'expired'].includes(b.status) ? 'closed' : 'current'}
              refunded={b.refunded}
            />
          </section>
          {b.requests.map((q) => (
            <section key={q.id}>
              <h2>
                {q.type === 'cancel' ? 'Cancellation' : 'Change'} ·{' '}
                {q.status === 'reconfirm' ? 'Review new quote' : q.status}
              </h2>
              <small>{new Date(q.at).toLocaleString()}</small>
              <p>{q.reason}</p>
              <p>{q.response}</p>
              {q.proposed && <Amounts data={q.proposed} mode={b.editable && current === q ? 'current' : 'history'} />}
              {b.editable && current === q && (
                <div className="actions">
                  {q.status === 'reconfirm' && (
                    <button disabled={pending} onClick={() => run({ action: 'accept', id: q.id, quote: q.proposed })}>
                      Accept revised terms and resubmit
                    </button>
                  )}
                  <button
                    className="secondary"
                    disabled={pending}
                    onClick={() => run({ action: 'withdraw', id: q.id })}
                  >
                    Withdraw request
                  </button>
                </div>
              )}
            </section>
          ))}
          {b.editable && !current && !mode && (
            <div className="actions">
              <button
                onClick={() => {
                  setMode('modify');
                  setDraft({
                    arrival: b.arrival,
                    departure: b.departure,
                    partySize: b.partySize,
                    quantities: Object.fromEntries(b.rooms.filter((r) => r.id).map((r) => [r.id!, r.quantity])),
                    selection: b.selection ?? {},
                  });
                }}
              >
                Request changes
              </button>
              <button className="secondary" onClick={() => setMode('cancel')}>
                Request cancellation
              </button>
            </div>
          )}
          {mode && (
            <section>
              <h2>{draft ? 'Change your stay' : 'Request cancellation'}</h2>
              <p>Your reservation stays unchanged until staff approve this request. Refunds require manual review.</p>
              {!draft && b.late && <p>Resort Admin review required.</p>}
              {draft && (
                <div className="guest-fields">
                  <div className="pair">
                    {(['arrival', 'departure'] as const).map((k) => (
                      <label key={k}>
                        {k === 'arrival' ? 'Arrival' : 'Departure'}
                        <input type="date" value={draft[k]} onChange={(e) => update({ [k]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                  <label>
                    Guests
                    <input
                      type="number"
                      min="1"
                      value={draft.partySize}
                      onChange={(e) => update({ partySize: +e.target.value })}
                    />
                  </label>
                  <div className="pair">
                    {b.spaces.map((s) => (
                      <label key={s.id}>
                        {s.name} · sleeps {s.sleeps}
                        <input
                          type="number"
                          min="0"
                          max={s.capacity}
                          value={draft.quantities[s.id] ?? 0}
                          onChange={(e) => {
                            const quantities = { ...draft.quantities };
                            if (+e.target.value) quantities[s.id] = +e.target.value;
                            else delete quantities[s.id];
                            update({ quantities });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <GuestExtras
                    addons={b.addons}
                    rooms={Object.keys(draft.quantities)}
                    value={draft.selection}
                    set={(selection) => update({ selection })}
                  />
                  <button disabled={pending} onClick={() => run({ action: 'preview', input: draft })}>
                    Check revised price
                  </button>
                  {preview && (
                    <>
                      <h2>Revised stay</h2>
                      <Amounts data={preview} />
                      <p>Change in total · {money(preview.total - b.total)}</p>
                    </>
                  )}
                </div>
              )}
              <label className="guest-fields">
                Reason or message
                <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              {draft && b.selection?.code && draft.selection.code !== b.selection.code && (
                <p>The original promotion {b.selection.code} will be removed.</p>
              )}
              <div className="actions">
                <button
                  disabled={pending || (!!draft && !preview)}
                  onClick={() => {
                    const { reference, status, editable, late, requests, spaces, addons, refunded, ...original } = b;
                    void run({
                      action: 'submit',
                      input: draft,
                      reason,
                      id: crypto.randomUUID(),
                      quote: preview ?? original,
                      accepted: true,
                    });
                  }}
                >
                  {draft ? 'Accept quote and submit' : 'Submit cancellation request'}
                </button>
                <button className="secondary" onClick={reset}>
                  Back
                </button>
              </div>
            </section>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
