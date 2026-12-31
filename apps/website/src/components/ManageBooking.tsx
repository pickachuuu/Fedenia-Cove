import { hosted } from '../lib/checkout-api';
import { isActivity } from '../../../../supabase/functions/_shared/demo/commerce';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Proposal, Summary, publicBooking } from '../../../../supabase/functions/_shared/demo/requests';
import { EditArrival, VisitDates } from './DayVisit';
import { GuestExtras, guestAction } from './GuestExtras';
import { RoomQuantity } from './QuantityStepper';
import StaySearch from './StaySearch';
import { useAvailability } from './useAvailability';
import { spaceTitle } from '../lib/spaces';
import { manilaToday, validateSearch, type Room } from '../lib/booking-preview';
import { money, time } from '../lib/room-details';

type Booking = ReturnType<typeof publicBooking>;
type Preview = Summary & { payable?: boolean; immediate?: boolean; reviewReason?: string };
function currentQuote(booking: Booking) {
  const { reference, status, editable, late, requests, spaces, addons, refunded, expectedArrivalMinutes, ...original } = booking;
  return original;
}
const key = 'cove-management-session';
function Cutoff({ data: q }: { data: Summary }) {
  if (q.cutoffHours === undefined) return null;
  return (
    <small>
      Cancellation cutoff ·{' '}
      {new Date(
        Date.parse(q.arrival + 'T00:00:00+08:00') + ((q.start ?? 840) - q.cutoffHours * 60) * 60000
      ).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}{' '}
      Manila time
    </small>
  );
}
function Amounts({
  data: q,
  mode = 'current',
  refunded = 0,
  itemized = false,
}: {
  data: Summary;
  mode?: 'current' | 'closed' | 'history';
  refunded?: number;
  itemized?: boolean;
}) {
  return (
    <>
      {!itemized && (
        <>
          <p>
            {dateLabel(q.arrival)} · {time(q.start ?? 840)} → {q.arrival !== q.departure && dateLabel(q.departure) + ' · '}{time(q.end ?? 720)} ·{' '}
            {q.partySize} {q.partySize === 1 ? 'guest' : 'guests'}
          </p>
          <p>{q.rooms.map((a) => a.quantity + ' × ' + a.name).join(', ')}</p>
        </>
      )}
      {q.charges?.map((c, i) => (
        <p key={i} className="row">
          <span>
            {dateLabel(c.date)} · {c.quantity} × {c.name} {c.percent ? '(' + c.percent + '%)' : ''}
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
      {(!itemized || mode === 'closed') && (
        <p className="row amount">
          {mode === 'closed' ? 'Original total' : mode === 'history' ? 'Past quote' : 'Total'}{' '}
          <b>{money(q.total)}</b>
        </p>
      )}
      {mode === 'closed' && (
        <>
          <p>
            Payments received {money(q.paid + refunded)} · Refunded {money(refunded)} · Net paid {money(q.paid)}
          </p>
          <p>No deposit or balance is due.</p>
        </>
      )}
      {mode === 'current' && itemized && q.deposit > q.paid && (
        <p className="row">
          Additional deposit due <b>{money(q.deposit - q.paid)}</b>
        </p>
      )}
      {mode === 'current' && !itemized && (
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
          <Cutoff data={q} />
        </>
      )}
    </>
  );
}
const dateLabel = (date: string) =>
  date
    ? new Date(date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Choose date';

function RoomName({ name, category }: { name: string; category?: string }) {
  const [title, type] = spaceTitle(name, category);
  return (
    <h2 className="room-name">
      {title}
      {type && (
        <>
          {' '}
          <em>{type}</em>
        </>
      )}
    </h2>
  );
}

type RoomChoice = { replace?: string };

function RoomPicker({
  choice,
  setChoice,
  rooms,
  options,
  quantities,
  original,
  change,
}: {
  choice?: RoomChoice;
  setChoice(value?: RoomChoice): void;
  rooms: Booking['spaces'];
  options: Room[];
  quantities: Proposal['quantities'];
  original: Map<string | undefined, number>;
  change(next: Proposal['quantities']): void;
}) {
  const picker = useRef<HTMLDivElement>(null);
  const selected = rooms.filter((room) => quantities[room.id]);
  const replacing = selected.find((room) => room.id === choice?.replace);
  const choosing = !!choice || !selected.length;
  const alternatives = rooms.filter(
    (room) => room.id !== replacing?.id && (quantities[room.id] ?? 0) < room.capacity
  );
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(6);
  const pages = Math.max(1, Math.ceil(alternatives.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = alternatives.slice(current * pageSize, (current + 1) * pageSize);

  useLayoutEffect(() => {
    if (!choosing) return;
    const grid = picker.current!.querySelector<HTMLElement>('.room-choices')!;
    const measure = () => {
      const style = getComputedStyle(grid);
      const columns = style.gridTemplateColumns.split(' ').length;
      const gap = parseFloat(style.rowGap);
      const height = parseFloat(style.gridAutoRows);
      const rows = Math.max(1, Math.floor((grid.clientHeight + gap + 0.5) / (height + gap)));
      setPageSize(rows * columns);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [choosing]);

  function focus(id?: string) {
    requestAnimationFrame(() => {
      const target = id ? document.getElementById('edit-' + id) : picker.current;
      target?.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
  }
  function choose(replace?: string) {
    setPage(0);
    setChoice({ replace });
    focus();
  }
  function adjust(id: string, next: number) {
    const updated = { ...quantities };
    if (replacing) {
      if (updated[replacing.id] === 1) delete updated[replacing.id];
      else updated[replacing.id]--;
    }
    if (next) updated[id] = next;
    else delete updated[id];
    change(updated);
    setChoice(undefined);
    setPage(0);
    if (choosing || !next) focus(next ? id : undefined);
  }
  return (
    <div className="room-picker" ref={picker}>
      {choosing && (
        <div className="row picker-heading">
          <strong>{replacing ? 'Replace one ' + replacing.name : 'Choose a room to add'}</strong>
          {pages > 1 && (
            <div className="room-pages">
              <button
                className="secondary"
                aria-label="Previous rooms"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                ‹
              </button>
              <small aria-live="polite">
                {current + 1} / {pages}
              </small>
              <button
                className="secondary"
                aria-label="Next rooms"
                disabled={current === pages - 1}
                onClick={() => setPage(current + 1)}
              >
                ›
              </button>
            </div>
          )}
        </div>
      )}
      <div className={choosing ? 'room-choices' : 'chosen-rooms'}>
        {(choosing ? visible : selected).map(({ id, name, sleeps, capacity }) => {
          const listing = options.find((room) => room.id === id);
          const photo = choosing ? listing?.photos[0]?.thumbnail : listing?.photos[0]?.card;
          const count = quantities[id] ?? 0;
          const image = photo && (
            <img
              src={photo}
              alt=""
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
            />
          );
          const booked = original.get(id);
          if (choosing)
            return (
              <button
                key={id}
                className="room-option secondary"
                aria-label={replacing ? 'Switch to ' + name : 'Add to stay, ' + name}
                onClick={() => adjust(id, count + 1)}
              >
                {image}
                <span>
                  <strong>{name}</strong>
                  <small>
                    Up to {sleeps} guests
                    {count ? ' · ' + count + ' selected' : booked ? ' · Original' : ''}
                  </small>
                </span>
              </button>
            );
          return (
            <div key={id} className="change-room" id={'edit-' + id}>
              {image}
              <div>
                <RoomName name={name} category={listing?.listing?.category} />
                <small>
                  Up to {sleeps} guests
                  {booked ? ' · ' + booked + ' originally booked' : ' · Added'}
                </small>
              </div>
              <div className="room-controls">
                <RoomQuantity
                  name={name}
                  count={count}
                  limit={capacity}
                  onChange={(_, next) => adjust(id, next)}
                />
              </div>
              {rooms.some((other) => other.id !== id && (quantities[other.id] ?? 0) < other.capacity) && (
                <button
                  className="secondary switch-room"
                  aria-label={'Switch room, ' + name}
                  onClick={() => choose(id)}
                >
                  Switch room
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!choosing && !!alternatives.length && (
        <button className="secondary add-room" onClick={() => choose()}>
          Add another room
        </button>
      )}
    </div>
  );
}

function StayView({
  overview,
  booking,
  draft,
  update,
  pending,
  check,
  preview,
  back,
  submit,
  notice,
  reason,
  setReason,
}: {
  overview: {
    editable: boolean;
    closed: boolean;
    cancelling: boolean;
    exit(): void;
    refresh(): void;
    actions: ReactNode;
    fields: ReactNode;
  };
  booking: Booking;
  draft: Proposal;
  update(patch: Partial<Proposal>): void;
  pending: boolean;
  check(): void;
  preview?: Preview;
  back(): void;
  submit(): void;
  notice: string;
  reason: string;
  setReason(value: string): void;
}) {
  const [panel, setPanel] = useState<'rooms' | 'dates'>();
  const [choice, setChoice] = useState<RoomChoice>();
  function goBack() {
    if (!choice) return back();
    setChoice(undefined);
    requestAnimationFrame(() => {
      const trigger = choice.replace
        ? document.getElementById('edit-' + choice.replace)?.querySelector<HTMLButtonElement>('.switch-room')
        : document.querySelector<HTMLButtonElement>('.room-picker .add-room');
      trigger?.focus();
    });
  }
  const tools = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeOutside(event: PointerEvent | FocusEvent) {
      if (tools.current?.open && !tools.current.contains(event.target as Node)) tools.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (preview || overview.cancelling || !overview.editable) {
      setPanel(undefined);
      setChoice(undefined);
    }
  }, [preview, overview.cancelling, overview.editable]);

  const today = manilaToday();
  const search = { arrival: draft.arrival, departure: draft.departure, guests: String(draft.partySize || '') };
  const { error } = validateSearch(search, today);
  // Public availability counts the guest's own rooms as occupied. Use only its photos.
  const { options } = useAvailability(booking.arrival, booking.departure, true);
  const selected = Object.keys(draft.quantities);
  const capacity = booking.spaces.reduce((sum, room) => sum + (draft.quantities[room.id] ?? 0) * room.sleeps, 0);
  const warning =
    error ||
    (!selected.length
      ? 'Choose a replacement room or discard changes to request cancellation.'
      : capacity < draft.partySize
        ? 'Add another room to accommodate all guests.'
        : '');
  const original = new Map(booking.rooms.map((room) => [room.id, room.quantity]));
  const rooms = [...booking.spaces].sort((a, b) => Number(original.has(b.id)) - Number(original.has(a.id)));
  const hasAddons = booking.addons.some((item) => !isActivity(item));
  const before = booking.selection?.extras ?? {};
  const after = draft.selection.extras ?? {};
  const dayVisit = booking.arrival === booking.departure;
  const stayChanges = [
    ...(dayVisit ? [['Visit date', dateLabel(booking.arrival), dateLabel(draft.arrival)]] : [
    ['Check-in', dateLabel(booking.arrival), dateLabel(draft.arrival)],
    ['Check-out', dateLabel(booking.departure), dateLabel(draft.departure)],
    ]),
    ...(dayVisit && preview?.start != null && preview.end != null && booking.start != null && booking.end != null
      ? [['Visit hours', time(booking.start) + ' – ' + time(booking.end), time(preview.start) + ' – ' + time(preview.end)]] : []),
    ['Guests', booking.partySize, draft.partySize || 'Enter guests'],
  ].filter(([, from, to]) => from !== to);
  const roomChanges = rooms
    .map((room) => [room.name, original.get(room.id) ?? 0, draft.quantities[room.id] ?? 0])
    .filter(([, from, to]) => from !== to);
  const extraChanges = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]), (id) => [
    booking.addons.find((a) => a.id === id)?.name ?? 'Extra',
    before[id] ?? 0,
    after[id] ?? 0,
  ]).filter(([, from, to]) => from !== to);
  const changes = [...stayChanges, ...roomChanges, ...extraChanges];
  const lostPromo = preview && booking.selection?.code && !preview.selection?.code;
  const removed = roomChanges.find(([, from, to]) => from === 1 && to === 0);
  const added = roomChanges.find(([, from, to]) => from === 0 && to === 1);
  const brief = [
    ...stayChanges,
    ...(roomChanges.length === 2 && removed && added ? [['Room', removed[0], added[0]]] : roomChanges),
    ...extraChanges,
  ];
  const nights = (Date.parse(booking.departure) - Date.parse(booking.arrival)) / 86400000;
  const dirty = changes.length > 0;
  const editable = overview.editable && !overview.cancelling && !preview;
  function editButton(target: 'dates' | 'rooms') {
    if (!editable) return null;
    const active = panel === target;
    const label = target === 'rooms' ? (dayVisit ? 'spaces' : 'rooms') : (dayVisit ? 'visit date and guests' : 'dates and guests');
    return (
      <button
        className="inline-edit"
        disabled={pending}
        aria-expanded={active}
        aria-label={active ? 'Done editing ' + label : 'Edit ' + label}
        onClick={() => {
          setChoice(undefined);
          setPanel(active ? undefined : target);
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {active ? (
            <path d="m5 12 4 4L19 6" />
          ) : target === 'rooms' ? (
            <path d="M2 19v-6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6M2 16h20M4 11V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v5M12 8v3" />
          ) : (
            <>
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M7 3v4m10-4v4M3 10h18" />
            </>
          )}
        </svg>
        {active ? 'Done' : (
          <span><span className="edit-verb">Edit </span>{label.replace(' and ', ' & ')}</span>
        )}
      </button>
    );
  }
  const payment = (
    <span className="booked-summary">
      <span className="row booked-cost">
        {dirty ? 'Booked total' : dayVisit ? 'Visit total' : 'Stay total'} <strong>{money(booking.total)}</strong>
      </span>
      <span className="booked-payments">
        {booking.total === booking.paid ? (
          <span className="paid">Paid in full</span>
        ) : (
          <>
            <span>
              Already paid <b>{money(booking.paid)}</b>
            </span>
            <span>
              {booking.paid > booking.total ? 'Overpayment' : 'Balance'}{' '}
              <b>{money(Math.abs(booking.total - booking.paid))}</b>
            </span>
          </>
        )}
      </span>
    </span>
  );
  const instant = preview?.immediate && !reason.trim();
  const payable = preview?.payable && !reason.trim();
  const difference = preview ? preview.total - booking.total : 0;
  return (
    <div className="stay-editor">
      <div className="stay-management">
        <h1 ref={heading} tabIndex={-1}>
          {overview.cancelling ? 'Request cancellation' : preview ? 'Review your changes' : 'Manage booking'}
        </h1>
        <div className="edit-content">
          {!preview && !overview.cancelling && (
            <>
              <div className="room-list">
                {booking.rooms
                  .filter((r) => !rooms.some((room) => room.id === r.id))
                  .map((r, i) => (
                    <p key={i}>
                      {r.quantity} × {r.name}
                    </p>
                  ))}
                {rooms
                  .filter((room) => draft.quantities[room.id])
                  .map((room) => {
                    const listing = options?.find((o) => o.id === room.id);
                    const photo = listing?.photos[0]?.card;
                    const count = draft.quantities[room.id];
                    return (
                      <div key={room.id} className="selected-room">
                        {photo && (
                          <img
                            src={photo}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.hidden = true;
                            }}
                          />
                        )}
                        <div>
                          <RoomName name={room.name} category={listing?.listing?.category} />
                          <small>
                            {count} {dayVisit ? (count === 1 ? 'space' : 'spaces') : (count === 1 ? 'room' : 'rooms')} · {dayVisit ? 'Up to' : 'Sleeps'} {count * room.sleeps}
                          </small>
                        </div>
                      </div>
                    );
                  })}
                {!selected.length && !booking.rooms.some((r) => !rooms.some((room) => room.id === r.id)) && (
                  <p>No rooms selected</p>
                )}
              </div>
              <div className="stay-actions" role="group" aria-label="Booking actions">
                {editButton('rooms')}
                {editButton('dates')}
                {!dirty && (
                  <details
                    className="booking-tools"
                    ref={tools}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.currentTarget.open = false;
                        event.currentTarget.querySelector('summary')?.focus();
                      }
                    }}
                  >
                    <summary aria-label="Booking options" title="Booking options">
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <circle cx="5" cy="12" r="2" />
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="19" cy="12" r="2" />
                      </svg>
                    </summary>
                    <div>
                      <button
                        className="secondary"
                        disabled={pending}
                        onClick={() => {
                          if (tools.current) {
                            tools.current.open = false;
                            tools.current.querySelector('summary')?.focus();
                          }
                          overview.refresh();
                        }}
                      >
                        Refresh booking
                      </button>
                      <button className="secondary" disabled={pending} onClick={overview.exit}>
                        Exit to booking lookup
                      </button>
                    </div>
                  </details>
                )}
              </div>
              {panel === 'rooms' && (
                <>
                  <RoomPicker
                    choice={choice}
                    setChoice={setChoice}
                    rooms={rooms}
                    options={options ?? []}
                    quantities={draft.quantities}
                    original={original}
                    change={(quantities) => update({ quantities })}
                  />

                  {choice && (
                    <button className="secondary inline-edit" onClick={goBack}>
                      Back to rooms
                    </button>
                  )}
                </>
              )}
              {panel === 'dates' && (
                <StaySearch
                  showAvailability={false}
                  dayVisit={dayVisit}
                  visitHours={booking.start != null && booking.end != null ? { start: booking.start, end: booking.end } : undefined}
                  rooms={[]}
                  today={today}
                  search={search}
                  onChange={({ arrival, departure, guests }) =>
                    update({ arrival, departure, partySize: Number(guests) })
                  }
                />
              )}
              {editable && hasAddons && (
                <details className="edit-extras">
                  <summary>Extras</summary>
                  <GuestExtras
                    addons={booking.addons}
                    rooms={selected}
                    value={draft.selection}
                    set={(selection) => update({ selection })}
                  />
                </details>
              )}
            </>
          )}
          {!dirty && overview.fields}
          <div className="edit-comparison" aria-live="polite">
            {!preview && brief.length > 0 && !choice && (
              <div className="edit-deltas">
                {brief.map(([label, from, to], index) => (
                  <span key={index}>
                    {label} {to === 0 ? 'removed' : from === 0 ? '× ' + to + ' added' : from + ' → ' + to}
                  </span>
                ))}
              </div>
            )}
            {preview && changes.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Changes</th>
                    <th>Booked</th>
                    <th>Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map(([label, from, to], i) => (
                    <tr key={i}>
                      <th scope="row">{label}</th>
                      <td>{from === 0 ? 'None' : from}</td>
                      <td>{to === 0 ? 'Removed' : to}</td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">{dayVisit ? 'Visit total' : 'Stay total'}</th>
                    <td>{money(booking.total)}</td>
                    <td>{money(preview.total)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Balance</th>
                    <td>{money(Math.max(0, booking.total - booking.paid))}</td>
                    <td>{money(Math.max(0, preview.total - preview.paid))}</td>
                  </tr>
                </tbody>
              </table>
            ) : null}
          </div>
          {preview && (
            <>
              <div className="edit-price">
                {lostPromo && <p>Promotion {booking.selection?.code} won’t apply to the revised stay.</p>}
                <strong>
                  {difference
                    ? money(Math.abs(difference)) + (difference > 0 ? ' more' : ' less')
                    : 'No price change'}
                </strong>
                <small>
                  Already paid {money(preview.paid)} · Additional deposit due{' '}
                  {money(Math.max(0, preview.deposit - preview.paid))}
                </small>
                {preview.paid > preview.total && (
                  <p>{money(preview.paid - preview.total)} overpaid. Staff will review your refund.</p>
                )}
              </div>
              <details>
                <summary>Revised stay and cancellation terms</summary>
                <div className="quote-detail">
                  <Amounts data={preview} />
                </div>
              </details>
              {payable && <p>Continue to hold the rooms for up to 10 minutes. Your original booking stays confirmed until payment succeeds.</p>}
              {preview.reviewReason && <p>{preview.reviewReason}</p>}
              <details
                className="edit-message"
                onToggle={(event) => {
                  if (event.currentTarget.open) event.currentTarget.querySelector('textarea')?.focus();
                }}
              >
                <summary>{reason ? 'Edit your message' : 'Add a message to the resort'}</summary>
                <div className="guest-fields">
                  {(preview.immediate || preview.payable) && <small>Adding a message sends the entire change to staff for review.</small>}
                  <textarea
                    aria-label="Message to the resort"
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>
              </details>
            </>
          )}
        </div>
        <div className="edit-footer">
          {!dirty ? (
            <>
              {notice && <small role="status">{notice}</small>}
              {overview.actions}
            </>
          ) : (
            <>
              <small role="status">
                {notice ||
                  warning ||
                  (preview
                    ? payable ? 'Availability is checked again before payment.' : instant
                      ? 'Your booking will update as soon as you confirm.'
                      : 'Your booking stays the same until staff approve your request.'
                    : changes.length
                      ? 'Review the new price before confirming.'
                      : '')}
              </small>
              <div className="edit-buttons">
                <button
                  className="secondary"
                  disabled={pending}
                  onClick={() => {
                    setChoice(undefined);
                    setPanel(undefined);
                    back();
                  }}
                >
                  {preview ? 'Edit' : 'Discard changes'}
                </button>
                <button
                  disabled={pending || !!warning || !changes.length}
                  onClick={
                    preview
                      ? submit
                      : () => {
                          setChoice(undefined);
                          check();
                        }
                  }
                >
                  {pending
                    ? preview
                      ? 'Sending…'
                      : 'Checking…'
                    : preview
                      ? payable ? 'Continue to payment' : instant ? 'Confirm changes' : 'Accept quote and submit'
                      : 'Check revised price'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <aside className="stay-ticket" aria-label="Booking summary">
        <div className="folio-cover">
          <h2>{dayVisit ? 'Your visit' : 'Your stay'}</h2>
          <p>
            {booking.partySize} {booking.partySize === 1 ? 'guest' : 'guests'}
            {booking.status !== 'confirmed' && (
              <span className="stay-status"> · {booking.status.replaceAll('_', ' ')}</span>
            )}
          </p>
        </div>
        {dayVisit && booking.start != null && booking.end != null
          ? <VisitDates date={dateLabel(booking.arrival)} start={booking.start} end={booking.end} />
          : <div className="stay-dates">
          <p>
            {dayVisit ? 'Starts' : 'Check-in'}<strong>{dateLabel(booking.arrival)}</strong>
            {time(booking.start ?? 840)}
          </p>
          <p className="night-stamp">
            {nights ? <><span>{nights}</span> {nights === 1 ? 'night' : 'nights'}</> : 'Day visit'}
          </p>
          <p>
            {dayVisit ? 'Ends' : 'Check-out'}<strong>{dateLabel(booking.departure)}</strong>
            {time(booking.end ?? 720)}
          </p>
        </div>}
        <div className="ticket-rooms">
          {booking.rooms.map((room, i) => (
            <p key={i}>{room.quantity} × {room.name}</p>
          ))}
        </div>
        <div className="folio-slip">
          {overview.closed ? (
            <details open>
              <summary>Payment details</summary>
              <div className="quote-detail">
                <Amounts data={booking} mode="closed" refunded={booking.refunded} itemized />
              </div>
            </details>
          ) : (
            <details className="payment-details">
              <summary title="Payment details">{payment}</summary>
              <div className="quote-detail">
                <Amounts data={booking} itemized />
              </div>
            </details>
          )}
        </div>
      </aside>
    </div>
  );
}

const accessEnabled = hosted || import.meta.env.DEV && !!import.meta.env.DEV_CHECKOUT;

function privateLink() {
  return location.hash === '#main-content' ? '' : location.hash.slice(1);
}

export function BookingSkeleton() {
  return (
    <div className="manage-booking editing" role="status" aria-label="Opening your reservation">
      <div className="stay-editor booking-skeleton" aria-hidden="true">
        <div className="stay-management">
          <span className="skeleton-title" />
          <div className="edit-content">
            <span className="selected-room" />
            <span className="skeleton-actions" />
            <span className="skeleton-row" />
          </div>
        </div>
        <span className="skeleton-ticket" />
      </div>
    </div>
  );
}

export default function ManageBooking() {
  // Opening the emailed URL in the lookup tab changes only the fragment.
  const [access, setAccess] = useState(() => ({ link: privateLink(), id: 0 }));
  useEffect(() => {
    function receiveLink() {
      const link = privateLink();
      if (link) setAccess((previous) => ({ link, id: previous.id + 1 }));
    }
    window.addEventListener('hashchange', receiveLink);
    return () => window.removeEventListener('hashchange', receiveLink);
  }, []);
  return <BookingAccess key={access.id} link={access.link} />;
}

function ChangePayment({ payment, pending, pay, refresh }: {
  payment: NonNullable<Booking['requests'][number]['payment']>;
  pending: boolean;
  pay(outcome: 'success' | 'declined'): void;
  refresh(): void;
}) {
  const [deadline] = useState(() => Date.now() + payment.remainingMs);
  const [seconds, setSeconds] = useState(() => Math.ceil(payment.remainingMs / 1000));
  const refreshed = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(left);
      if (!left) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [deadline]);
  useEffect(() => {
    if (!seconds && !pending && !refreshed.current) {
      refreshed.current = true;
      refresh();
    }
  }, [seconds, pending, refresh]);
  return <section className="change-payment" aria-label="Change payment">
    <strong>Additional deposit · {money(payment.amount)}</strong>
    <p>Rooms held for <span role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span></p>
    <small>Demo payment only. Your original stay remains confirmed until payment succeeds.</small>
    <div className="actions">
      <button disabled={pending || !seconds} onClick={() => pay('success')}>Simulate payment</button>
      <button className="secondary" disabled={pending || !seconds} onClick={() => pay('declined')}>Simulate decline</button>
    </div>
  </section>;
}

function BookingAccess({ link }: { link: string }) {
  const [booking, setBooking] = useState<Booking>();
  const [cancelling, setCancelling] = useState(false);
  const [draft, setDraft] = useState<Proposal>();
  const [priced, setPriced] = useState<{ draft: Proposal; quote: Preview }>();
  const preview = priced && priced.draft === draft ? priced.quote : undefined;
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const [session, setSession] = useState(() => sessionStorage.getItem(key));
  const [recovery, setRecovery] = useState<'link' | 'session' | 'invalid'>();
  const [sent, setSent] = useState(false);
  const [opening, setOpening] = useState(accessEnabled && !!(link || session));
  const active = useRef(true);
  const b = booking;
  const current = b?.requests.find((q) => ['pending', 'reconfirm', 'awaiting_payment', 'paying'].includes(q.status));
  function reset() {
    setCancelling(false);
    setPriced(undefined);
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
        if (recovery) {
          setSent(true);
          return;
        }
        setNotice(
          'If the details match, check your booking email for a single-use link. It expires in 15 minutes.'
        );
      } else if (body.action === 'preview') {
        const quote = await guestAction<Preview>({ ...body, token: session });
        if (draft) setPriced({ draft, quote });
      } else {
        let token = session;
        if (body.action === 'redeem') {
          token = (await guestAction<{ session: string }>({ action: 'redeem', token: link })).session;
          if (!active.current) return;
          sessionStorage.setItem(key, token);
          setSession(token);
          body = { action: 'view' };
        }
        const data = await guestAction<Booking>({ ...body, token });
        setBooking(data);
        if (body.action === 'arrival') setNotice('Expected arrival saved. Your reserved hours are unchanged.');
        const saved = data.requests.find(q => q.id === body.id);
        if (body.action === 'view' && current?.status === 'paying' &&
            data.requests.some(q => q.id === current.id && q.status === 'expired'))
          setNotice('Payment hold expired. Your original booking is unchanged.');
        if (body.action === 'submit' || body.action === 'pay-change' || body.action === 'start-change') {
          if (saved?.status === 'approved') setNotice('Booking updated. Your changes are confirmed.');
          if (saved?.status === 'pending') setNotice('Request sent. Your booking stays the same until staff approve it.');
          if (saved?.status === 'payment_review') setNotice(saved.response ?? 'Payment needs staff review.');
        }
        if (body.action === 'withdraw' && saved?.status === 'withdrawn') setNotice('Changes cancelled. Your original booking is unchanged.');
        reset();
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Please try again.';
      if (!active.current) return;
      if (body.action === 'redeem' && /expired|already used|check the guest details/i.test(message)) {
        exit();
        setRecovery(/check the guest details/i.test(message) ? 'invalid' : 'link');
        return;
      }
      if (message.startsWith('Access expired')) {
        exit();
        setRecovery('session');
        return;
      }
      setNotice(message);
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    active.current = true;
    if (!started.current) {
      started.current = true;
      if (link) history.replaceState(history.state, '', location.pathname);
      if (opening) {
        if (link) exit();
        void run({ action: link ? 'redeem' : 'view' }).finally(() => setOpening(false));
      }
    }
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      exit();
      setRecovery('session');
    }, 1800000);
    return () => clearTimeout(timer);
  }, [session]);

  if (opening) return <BookingSkeleton />;
  if (b) {
    const booked: Proposal = {
      arrival: b.arrival,
      departure: b.departure,
      partySize: b.partySize,
      quantities: Object.fromEntries(b.rooms.filter((r) => r.id).map((r) => [r.id!, r.quantity])),
      selection: b.selection ?? {},
    };
    const closed = ['cancelled', 'no_show', 'expired'].includes(b.status);
    const overview = {
      editable: b.editable && !current,
      cancelling,
      closed,
      exit,
      refresh: () => run({ action: 'view' }),
      actions: cancelling ? (
        <div className="edit-buttons">
          <button className="secondary" disabled={pending} onClick={reset}>
            Back
          </button>
          <button
            disabled={pending}
            onClick={() => {
              void run({
                action: 'submit',
                reason,
                id: crypto.randomUUID(),
                quote: currentQuote(b),
                accepted: true,
              });
            }}
          >
            Submit cancellation request
          </button>
        </div>
      ) : null,
      fields: (
        <>
          {cancelling && (
            <section>
              <p>
                Your reservation stays unchanged until staff approve this request. Refunds require manual review.
              </p>
              <Cutoff data={b} />
              {b.late && <p>Resort Admin review required.</p>}
              <label className="guest-fields">
                Reason or message
                <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            </section>
          )}

          {!cancelling && (
            <>
              {b.editable && current?.status !== 'paying' && b.arrival === b.departure && b.start != null && b.end != null &&
                <EditArrival key={[b.reference,b.arrival,b.start,b.end,b.expectedArrivalMinutes].join('-')}
                  start={b.start} end={b.end} saved={b.expectedArrivalMinutes} pending={pending}
                  save={minutes => run({action:'arrival', date:b.arrival, minutes:minutes ?? null})} />}
              {[...b.requests]
                .sort((a, b) => Number(b === current) - Number(a === current))
                .map((q) => (
                  <details key={q.id} open={current === q}>
                    <summary>
                      {q.type === 'checkout' ? 'Checkout' : q.type === 'cancel' ? 'Cancellation' : 'Change'} ·{' '}
                      {q.status === 'reconfirm' ? 'Review new quote' : q.status === 'paying' ? 'Payment in progress' : q.status.replaceAll('_', ' ')}
                    </summary>
                    <div className="quote-detail">
                      <small>{new Date(q.at).toLocaleString()}</small>
                      <p>{q.reason}</p>
                      <p>{q.response}</p>
                      {q.desk && q.status === 'paying' && <p>Please complete the extension at the front desk.</p>}
                      {!hosted && !q.desk && q.status === 'paying' && q.payment && (
                        <ChangePayment key={q.payment.id} payment={q.payment} pending={pending}
                          refresh={() => run({ action: 'view' })}
                          pay={outcome => run({ action: 'pay-change', id: q.id, payment: q.payment!.id,
                            amount: q.payment!.amount, currency: 'PHP', outcome })} />
                      )}
                      {q.status === 'awaiting_payment' && <p>Staff approved the quote. Rooms are reserved only when you start payment.</p>}
                      {q.proposed && (
                        <Amounts data={q.proposed} mode={b.editable && current === q ? 'current' : 'history'} />
                      )}
                      {b.editable && current === q && (
                        <div className="actions">
                          {q.status === 'awaiting_payment' && (
                            <button disabled={pending} onClick={() => run({ action: 'start-change', id: q.id, quote: q.proposed })}>
                              Continue to payment
                            </button>
                          )}
                          {q.status === 'reconfirm' && (
                            <button
                              disabled={pending}
                              onClick={() => run({ action: 'accept', id: q.id, quote: q.proposed })}
                            >
                              Accept revised terms and resubmit
                            </button>
                          )}
                          <button
                            className="secondary"
                            disabled={pending}
                            onClick={() => run({ action: 'withdraw', id: q.id })}
                          >
                            {q.status === 'paying' ? 'Cancel changes' : 'Withdraw request'}
                          </button>
                        </div>
                      )}
                    </div>
                  </details>
                ))}

              {!closed && (
                <details className="cancellation-policy">
                  <summary>Cancellation policy</summary>
                  <div className="quote-detail">
                    <Cutoff data={b} />
                    <small>{b.terms ?? 'Contact staff for the original terms.'}</small>
                    {b.editable && !current && (
                      <button
                        className="secondary"
                        disabled={pending}
                        onClick={() => {
                          setNotice('');
                          setCancelling(true);
                        }}
                      >
                        Request cancellation
                      </button>
                    )}
                  </div>
                </details>
              )}
            </>
          )}
        </>
      ),
    };
    return (
      <div className="manage-booking editing">
        <StayView
          booking={b}
          draft={draft ?? booked}
          overview={overview}
          update={(patch) => {
            setNotice('');
            setDraft({ ...(draft ?? booked), ...patch });
            setPriced(undefined);
          }}
          pending={pending}
          preview={preview}
          reason={reason}
          setReason={setReason}
          notice={notice}
          check={() => run({ action: 'preview', input: draft, explain: true })}
          back={() => {
            setNotice('');
            if (preview) setPriced(undefined);
            else reset();
          }}
          submit={() => {
            if (!preview) return;
            const { immediate, reviewReason, payable, ...quote } = preview;
            void run({
              action: 'submit',
              input: draft,
              reason,
              id: crypto.randomUUID(),
              quote,
              reserveFrom: payable && !reason.trim() ? currentQuote(b) : undefined,
              applyFrom: immediate && !reason.trim() ? currentQuote(b) : undefined,
              accepted: true,
            });
          }}
        />
      </div>
    );
  }
  return (
    <div className={recovery ? 'manage-booking editing access-recovery' : 'manage-booking'}>
      {!recovery && <small>Demo · Website reservations only.</small>}
      {!accessEnabled ? (
        <p>Guest access is available in the local booking demo.</p>
      ) : (
        <form
          className="guest-fields booking-lookup"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ ...Object.fromEntries(new FormData(e.currentTarget)), action: 'lookup' });
          }}
        >
          {recovery ? (
            <header role={sent ? 'status' : 'alert'}>
              <div className={sent ? 'link-status sent' : 'link-status'}>
                <svg
                  aria-hidden="true"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {sent ? (
                    <>
                      <rect x="2" y="5" width="20" height="14" rx="3" />
                      <path d="m3 7 9 6 9-6" />
                    </>
                  ) : (
                    <>
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </>
                  )}
                </svg>
                {sent
                  ? 'Private booking link'
                  : recovery === 'session'
                    ? 'Session expired'
                    : recovery === 'invalid'
                      ? 'Invalid booking link'
                      : 'Link expired or already used'}
              </div>
              <h1>{sent ? 'Check your email' : 'Get a new booking link'}</h1>
              <p>
                {sent
                  ? 'If your details match a reservation, you’ll receive a single-use link. Open it within 15 minutes.'
                  : recovery === 'session'
                    ? 'For your privacy, your booking session has ended. Enter your details to continue.'
                    : 'Private links work once and expire after 15 minutes. Enter your booking details to receive a new link.'}
              </p>
            </header>
          ) : (
            <h2>Find your booking</h2>
          )}
          {sent ? (
            <button type="button" className="secondary" onClick={() => setSent(false)}>
              Try different details
            </button>
          ) : (
            <>
              <label>
                Booking reference
                <input name="reference" required maxLength={128} />
              </label>
              <label>
                Booking email
                <input name="email" type="email" required />
              </label>
              <button disabled={pending}>
                {pending ? 'Requesting link…' : recovery ? 'Email me a new link' : 'Email my private link'}
              </button>
            </>
          )}
        </form>
      )}
      {!b && notice && <p role="status">{notice}</p>}
    </div>
  );
}
