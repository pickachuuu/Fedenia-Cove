'use client';

import { extensionDue } from '../../../../../supabase/functions/_shared/demo/requests';
import { Button } from '@heroui/react/button';
import { validExpectedArrival, assignmentLabel, assignLines, begins, ends, freeUnits, moveBooking, suggestMove, unitName, type Choices, type Move } from './preview-data';

import { PriceBreakdown } from './price-breakdown';
import { ReservationGuestFields } from './reservation-guest-fields';
import { GuestPicker } from '../guests/guest-picker';
import { TextField } from '@heroui/react/textfield';
import { TextArea } from '@heroui/react/textarea';
import { Label } from '@heroui/react/label';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { sameContact } from './preview-data';
import { Field, Review, StaffDialog, useDraft, useSteps } from '../../components/dialogs/dialog';
import s from '../../components/dialogs/dialog.module.css';
import { type GuestProfile, formatArrivalTime, rateLabels } from './preview-data';
import { bookingPlans, planKey, visitStay } from './booking-rates';
import { StayDateRange, type DateRange } from '@fedenia/shared/stay-date-range';
import { BookingDatePicker } from './booking-date-picker';
import { ExpectedArrival, StayTimeField } from './stay-time-field';
import { Choice } from './choice';
import { defaultTerms, bookingRestriction, defaultPolicy, type ResortPolicy, resortSchedule, nights, overnight, clockTime, duration, matchesRate, ratesFor, sameSchedule, scheduleLabel } from './preview-data';
import { parseDate, Time } from '@internationalized/date';
import { useState } from 'react';
import { type AccommodationType, amountReceived, availableUnits, compactAccommodationName, formatDate, formatMoney, isStayLocked,
  parseDepositAmount, quantitiesForUnits, quoteStay, resortCapacity, categoriesFor, exclusiveProblem, wholeResortLabel,
  type AccommodationId, type Quantities, type Reservation, type Stay, type WholeResortTerms } from './preview-data';
import { ReservationAccommodationPicker } from './reservation-accommodation-picker';
import type { ReservationDraft } from './workspace';

function toStay({ start, end }: DateRange): Stay {
  return { arrival: start.toString(), departure: end.toString() };
}

export function ReservationDialog({ profiles = [], policy = defaultPolicy, temporary, initialGuestId, initialGuest, rooms, propertyDate, reservations, reservation, onCancel, onSave }: {
  profiles?: GuestProfile[];
  policy?: ResortPolicy;
  rooms: AccommodationType[];
  propertyDate: string;
  reservations: Reservation[];
  reservation?: Reservation;
  onCancel(): void;
  temporary?: boolean;
  initialGuestId?: string;
  initialGuest?: GuestProfile;
  onSave(draft: ReservationDraft): Promise<string | undefined>;
}) {
  const permissions = useStaffPermissions();
  const lookup = !reservation && permissions.includes('guests.view') && profiles.length > 0;
  const steps = useSteps(!!reservation);
  const contact = reservation?.guest ?? initialGuest;
  const { draft: d, update, form } = useDraft({
    guestId: initialGuestId, separateGuest: false, note: '',
    name: contact?.name ?? '', email: contact?.email ?? '', phone: contact?.phone ?? '',
  });
  const { setError } = form;
  const wholeResortCapacity = resortCapacity(rooms);
  const [today] = useState(() => parseDate(propertyDate));
  const [dates, setDates] = useState<DateRange | null>(() => reservation
    ? { start: parseDate(reservation.arrival), end: reservation.arrival === reservation.departure ? parseDate(reservation.arrival).add({ days: 1 }) : parseDate(reservation.departure) }
    : { start: today, end: today.add({ days: 1 }) });
  const [guestCount, setGuestCount] = useState(String(reservation?.partySize ?? 1));
  const dayPackage = policy.exclusive?.day;
  const savedDay = reservation?.wholeResort && reservation.schedule?.kind === 'day' ? reservation.schedule : undefined;
  const [mode, setMode] = useState(() => {
    if (reservation?.wholeResort) return savedDay ? 'event' : 'exclusive';
    const initialItems = reservation ? rooms.filter(item => reservation.units.some(unit => unit.type === item.id)) : rooms;
    return initialItems.length && initialItems.every(item => item.facility) ? 'facility' : 'stay';
  });
  const unitCount = rooms.reduce((sum, item) => sum + item.capacity, 0);
  const isWholeResort = mode === 'exclusive' || mode === 'event';
  const inventory = rooms.filter(item => !!item.facility === (mode === 'facility'));
  const [customTotal, setPackageTotal] = useState<string | undefined>(() => reservation?.wholeResort ? (reservation.total / 100).toFixed(2) : undefined);
  const [customDeposit, setPackageDeposit] = useState<string | undefined>(() => reservation?.wholeResort ? (reservation.deposit / 100).toFixed(2) : undefined);
  const [holdUntil, setHoldUntil] = useState(() => reservation?.holdUntil
    ? new Date(Date.parse(reservation.holdUntil) + 8 * 60 * 60_000).toISOString().slice(0, 16) : '');
  const [extras,setExtras]=useState(reservation?.selection?.extras ?? {});
  const [code,setCode]=useState(reservation?.selection?.code ?? '');
  const [quantities, setQuantities] = useState<Quantities>(() => reservation && !reservation.wholeResort ? quantitiesForUnits(reservation.units) : {});
  const [arrivalTime, setArrivalTime] = useState<Time | null>(() => {
    const minutes = reservation?.expectedArrivalMinutes;
    return minutes === undefined ? null : new Time(Math.floor(minutes / 60), minutes % 60);
  });
  const closed = reservation && isStayLocked(reservation);
  const bookedTypes = new Set(reservation?.units.map(({ type }) => type));
  const { choices, initial } = bookingPlans(inventory, policy, reservation?.units.some(unit => inventory.some(item => item.id === unit.type)) ? reservation : undefined);
  const [key, setKey] = useState(initial);
  const plan = choices.get(key) ?? choices.get(initial)!;
  const [visitDate, setVisitDate] = useState(reservation?.arrival ?? propertyDate);
  const [time, setTime] = useState(clockTime(reservation?.schedule?.start ?? 540));
  const minimumHours = Math.min(24, ...inventory.flatMap(ratesFor).flatMap(rate => rate.kind === 'hourly' ? [rate.hours] : []));
  const [hours, setHours] = useState(String(reservation?.schedule?.kind === 'hourly' ? duration(reservation) : minimumHours));
  const timed = mode === 'event' || (!isWholeResort && plan.kind !== 'overnight');
  const exclusiveSchedule = reservation?.wholeResort && !savedDay && dates?.start.toString() === reservation.arrival
    && dates.end.toString() === reservation.departure ? reservation.schedule ?? overnight : resortSchedule(policy);
  const eventSchedule = savedDay && visitDate === reservation?.arrival ? savedDay : dayPackage;
  const stay: Stay | null = mode === 'event' ? eventSchedule && visitDate ? {
    arrival: visitDate, departure: visitDate, schedule: { kind: 'day', start: eventSchedule.start, end: eventSchedule.end },
  } : null : timed ? visitStay(plan, visitDate, time, hours)
    : dates && dates.start.compare(dates.end) < 0 ? {
      ...toStay(dates), schedule: isWholeResort ? exclusiveSchedule : plan.kind === 'overnight'
        ? { kind: 'overnight', start: plan.start, end: plan.end } : undefined,
    } : null;
  const scope = JSON.stringify([mode, stay]);
  const [approval, approve] = useState<{ scope: string; type: string; move: Move; label: string }>();
  const proposal = approval?.scope === scope && quantities[approval.type] ? approval : undefined;
  const source = proposal && reservations.find(r => r.reference === proposal.move.reference);
  const moved = source && proposal && moveBooking(source, proposal.move, rooms, reservations, '', true);
  const working = moved && typeof moved !== 'string' ? reservations.map(r => r === source ? moved : r) : reservations;
  const [manual, choose] = useState<{ scope: string; picks: Choices }>();
  const picks = manual?.scope === scope ? manual.picks : {};
  const options = isWholeResort ? [] : inventory.flatMap((type) => {
    const rate = ratesFor(type).find(rate => planKey(rate) === planKey(plan));
    const original = reservation && !reservation.wholeResort && bookedTypes.has(type.id) && key === initial;
    if (!rate && !original) return [];
    const originalTime = original && stay && sameSchedule(reservation, stay)
      && reservation.arrival === stay.arrival && reservation.departure === stay.departure;
    const minimum = plan.kind === 'overnight' ? type.minimumNights ?? 1 : 0;
    const eligible = originalTime || (rate && stay && matchesRate(rate, stay) && nights(stay) >= minimum);
    return [{
      type, rate, eligible,
      name: compactAccommodationName(type.name),
      quantity: quantities[type.id] ?? 0,
      available: closed || !stay ? null : eligible ? availableUnits(type, stay, working, reservation?.reference) : 0,
    }];
  }).sort((first, second) => Number(bookedTypes.has(second.type.id)) - Number(bookedTypes.has(first.type.id))
    || Number(first.available === 0) - Number(second.available === 0));
  const selected = options.filter(({ quantity }) => quantity > 0);
  const roomCount = selected.reduce((total, { quantity }) => total + quantity, 0);
  const capacity = selected.reduce((total, { type, quantity }) => total + type.occupancy * quantity, 0);
  const selection = `${roomCount} ${roomCount === 1 ? 'unit' : 'units'} selected${roomCount > 0 ? ` · Up to ${capacity} guests` : ''}`;
  const suggested = mode === 'event' ? dayPackage?.price : stay && policy.exclusive?.nightly ? nights(stay) * policy.exclusive.nightly : undefined;
  const packageTotal = customTotal ?? (suggested ? (suggested / 100).toFixed(2) : '');
  const packageAmount = parseDepositAmount(packageTotal);
  const packageDeposit = customDeposit ?? (packageAmount ? (Math.round(packageAmount / 2) / 100).toFixed(2) : '');
  const depositAmount = parseDepositAmount(packageDeposit);
  const canSetHold = !closed && reservation?.status !== 'confirmed' && depositAmount !== 0;
  const holdDate = canSetHold && holdUntil ? new Date(`${holdUntil}+08:00`) : null;
  const holdValue = holdDate && Number.isFinite(holdDate.getTime()) ? holdDate.toISOString() : undefined;
  const terms: WholeResortTerms | undefined = isWholeResort && packageAmount !== undefined && depositAmount !== undefined
    ? { total: packageAmount, deposit: depositAmount, holdUntil: closed ? reservation.holdUntil : holdValue } : undefined;
  const conflict = isWholeResort && stay && !closed ? exclusiveProblem(stay, Number(guestCount), rooms, reservations, policy, reservation) : undefined;
  const quote = !closed && stay && (isWholeResort ? terms !== undefined : roomCount > 0)
    ? quoteStay(stay, Number(guestCount), quantities, working, reservation, terms, rooms, policy, propertyDate, {extras,code}) : null;
  const message = quote && 'error' in quote ? quote.error : undefined;
  const price = quote && 'total' in quote ? quote : null;
  const assigned = price && stay ? assignLines(price.units, stay, rooms, working, reservation, picks) : [];
  const extension = price && stay && reservation ? extensionDue(reservation, stay, price.total) : 0;
  const received = reservation ? amountReceived(reservation) : 0;
  const hasSelection = isWholeResort || roomCount > 0;
  const details = JSON.stringify({ mode, dates, visitDate, key, time, hours, guestCount, arrivalTime, customTotal,
    customDeposit, holdUntil, extras, code, quantities: Object.entries(quantities).filter(([, count]) => count) });
  const [original] = useState(details);

  function resetAssignments() {
    approve(undefined);
    choose(undefined);
  }

  function changeQuantity(id: AccommodationId, delta: number, available: number | null) {
    if (delta < 0 && proposal?.type === id) approve(undefined);
    if (delta < 0 && picks[id]) {
      const next = { ...picks };
      if ((quantities[id] ?? 0) <= 1) delete next[id];
      else next[id] = next[id].slice(0, -1);
      choose({ scope, picks: next });
    }
    setQuantities((current) => {
      const next = (current[id] ?? 0) + delta;
      if (next < 0 || (delta > 0 && (available === null || next > available))) return current;
      return { ...current, [id]: next };
    });
    setError('');
  }

  const guest = { name: d.name.trim(), phone: d.phone.trim(), email: d.email.trim() };
  const guests = Number(guestCount);
  const dayPackageVisit = !isWholeResort && stay?.schedule?.kind === 'day';
  const estimate = arrivalTime ? arrivalTime.hour * 60 + arrivalTime.minute : undefined;
  function validate(index: number) {
    if (index === 0) {
      if (!stay || (!reservation && stay.arrival < propertyDate)) return timed
        ? 'Choose a valid visit date and time.' : 'Choose a check-in date and a later checkout date.';
      if (dayPackageVisit && !validExpectedArrival(stay.schedule, estimate))
        return 'Choose an expected arrival within the visit hours.';
      if (!Number.isSafeInteger(guests) || guests < 1) return 'Enter a whole number of guests greater than zero.';
      if (conflict) return conflict;
      if (!reservation || stay.arrival !== reservation.arrival || stay.departure !== reservation.departure)
        return bookingRestriction(stay, policy.terms ?? defaultTerms, reservation?.arrival === stay.arrival ? undefined : propertyDate);
    }
    if (index === 1 && !closed) {
      if (isWholeResort && !terms) return 'Enter a package total and deposit in pesos, with up to two decimal places.';
      if (isWholeResort && holdDate && !holdValue) return 'Enter a valid hold expiry.';
      if (!hasSelection) return 'Choose at least one unit.';
      if (message) return message;
      if (typeof assigned === 'string') return assigned;
      if (typeof moved === 'string') return moved;
    }
    if (index === 2) {
      if (lookup && !d.guestId && !d.separateGuest && profiles.some(profile => sameContact(profile, guest))) {
        return 'Select the matching guest or create a separate profile.';
      }
      if (!guest.name) return 'Enter the lead guest’s name.';
      if (guest.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email)) return 'Enter a valid email address.';
    }
  }

  async function save() {
    if (!stay) return 'Check the stay dates.';
    return onSave({
      ...stay,
      guest, choices: picks, move: proposal?.move,
      guestId: d.guestId, separateGuest: d.separateGuest, note: d.note.trim() || undefined,
      partySize: Number(guestCount),
      selection: isWholeResort ? undefined : {extras,code},
      quantities: isWholeResort ? {} : quantities,
      wholeResort: terms,
      expectedArrivalMinutes: closed && reservation ? reservation.expectedArrivalMinutes : timed && !dayPackageVisit ? stay.schedule?.start : estimate,
    });
  }

  const staySummary = stay && <>{formatDate(stay.arrival)}{stay.arrival !== stay.departure && ' – ' + formatDate(stay.departure)}
    {' · '}{guests} {guests === 1 ? 'guest' : 'guests'}<br />{scheduleLabel(stay)}
    {(!timed || dayPackageVisit) && arrivalTime && ' · Expected at ' + formatArrivalTime(arrivalTime.hour * 60 + arrivalTime.minute)}</>;
  const spaces = isWholeResort ? 'Entire resort' + (terms?.holdUntil ? ' · Hold until ' + holdUntil.replace('T', ' ') + ' Manila time' : '')
    : selected.map(({ type, quantity, name }) => <p key={type.id}>{quantity} × {name}</p>);
  const labels = ['Stay', 'Spaces', 'Guest', 'Review'];
  return <StaffDialog icon="reservations" title={reservation ? 'Edit reservation' : 'New reservation'}
    subtitle={reservation ? reservation.guest.name + ' · ' + reservation.reference :
      temporary ? 'Temporary booking. Use sample guest details.' : 'Use sample guest details. Changes are shared with staff.'}
    form={{ ...form, dirty: form.dirty || details !== original }} close={onCancel} save={save}
    steps={{ ...steps, labels, validate }} action={extension ? 'Hold extension' : reservation ? 'Save changes' : 'Create reservation'}
    summary={price || closed ? <div className={s.summary} aria-live="polite">
      {reservation && price && price.total !== reservation.total && <span>Previous total <strong>{formatMoney(reservation.total)}</strong></span>}
      <span>Stay total <strong>{formatMoney(price?.total ?? reservation!.total)}</strong></span>
      {received > 0 && <span>Received <strong>{formatMoney(received)}</strong></span>}
      {price && (received > price.total ? <span>Overpayment <strong>{formatMoney(received - price.total)}</strong></span>
        : reservation?.status === 'confirmed' ? <span>Balance due <strong>{formatMoney(price.total - received)}</strong></span>
        : <span>Deposit due <strong>{formatMoney(Math.max(0, price.deposit - received))}</strong></span>)}
    </div> : null}>
    {closed && <p className={s.note}>Stay details are read-only for this reservation.</p>}
    {closed && steps.step === 0 && <p>{staySummary}</p>}
    {closed && steps.step === 1 && <div>{spaces}</div>}
    {!closed && steps.step === 0 && <>
      <h3>Stay details</h3>
      <div className={s.pair}>
        <Choice popoverClassName={s.choiceMenu} label="Booking type" value={mode} options={{
          ...(!rooms.length || rooms.some(item => !item.facility) ? { stay: 'Accommodation' } : {}),
          ...(rooms.some(item => item.facility) ? { facility: 'Facility' } : {}),
          ...(wholeResortCapacity || mode === 'exclusive' ? { exclusive: 'Entire resort · Overnight' } : {}),
          ...(dayPackage || savedDay ? { event: 'Entire resort · Day use' } : {}),
        }} set={value => {
          if (value === mode) return;
          resetAssignments();
          setMode(value);
          setKey('');
          const nextItems = rooms.filter(item => !!item.facility === (value === 'facility'));
          setHours(String(Math.min(24, ...nextItems.flatMap(ratesFor).flatMap(rate => rate.kind === 'hourly' ? [rate.hours] : []))));
          setQuantities({});
          setPackageTotal(undefined);
          setPackageDeposit(undefined);
          setHoldUntil('');
          setError('');
        }} />
        {!isWholeResort && choices.size > 1 ? <Choice popoverClassName={s.choiceMenu} label="Stay rate" value={planKey(plan)}
          options={Object.fromEntries([...choices.keys()].map(label => [label, label]))}
          set={value => { resetAssignments(); setKey(value); setQuantities({}); setError(''); }} /> :
          <div className={s.rate}><strong>Stay rate</strong><span>{isWholeResort ? timed ? 'Day use' : 'Overnight' : rateLabels[plan.kind]}</span></div>}
      </div>
      {timed ? <>
        <BookingDatePicker label="Visit date" value={visitDate} minimum={reservation ? undefined : propertyDate}
          onChange={value => { resetAssignments(); setVisitDate(value); setError(''); }} />
        {!isWholeResort && plan.kind !== 'day' && <div className={s.pair}>
          <StayTimeField label="Start time" initial={time} onChange={value => { resetAssignments(); setTime(value); setError(''); }} />
          {plan.kind === 'hourly' && <Field label="Hours" type="number" min={1} max={24} value={hours}
            set={value => { resetAssignments(); setHours(value); setError(''); }} />}
        </div>}
      </> : <StayDateRange minimumDate={reservation ? undefined : today} isDisabled={form.pending}
        value={dates} onChange={next => { resetAssignments(); setDates(next); setError(''); }} />}
      <div className={s.pair}>
        <Field label="Guests" type="number" min={1} value={guestCount} set={value => { setGuestCount(value); setError(''); }} />
        {(!timed || dayPackageVisit) && <ExpectedArrival value={arrivalTime} onChange={setArrivalTime} />}
      </div>
      {stay && <p className={s.note}>{scheduleLabel(stay)}{timed ? stay.departure !== stay.arrival && ' next day'
        : ' · ' + nights(stay) + (nights(stay) === 1 ? ' night' : ' nights')} · Manila time</p>}
    </>}
    {!closed && steps.step === 1 && (isWholeResort ? <>
      <h3>Exclusive use</h3>
      <p className={s.note}>{mode === 'event' ? 'Day use · Up to ' + (dayPackage?.guests ?? reservation?.partySize) + ' guests'
        : wholeResortLabel + ' · Sleeps ' + wholeResortCapacity}. All spaces will be reserved for this stay.</p>
      <details className={s.note}>
        <summary>Included inventory · {unitCount} {unitCount === 1 ? 'unit' : 'units'}</summary>
        {rooms.map(item => <p key={item.id}>{item.capacity} × {compactAccommodationName(item.name)}</p>)}
      </details>
      <div className={s.pair}>
        <Field label="Package total (₱)" inputMode="decimal" value={packageTotal} set={value => { setPackageTotal(value); setError(''); }} />
        <Field label="Required deposit (₱)" inputMode="decimal" value={packageDeposit} set={value => { setPackageDeposit(value); setError(''); }} />
      </div>
      <p className={s.note}>{depositAmount === 0 ? 'Zero deposit confirms the booking immediately.' :
        'Without an expiry, a pending booking holds all inventory until confirmed or cancelled.'}</p>
      {canSetHold && <BookingDatePicker label="Hold expires (Manila time, optional)" includeTime value={holdUntil}
        onChange={value => { setHoldUntil(value); setError(''); }} />}
    </> : <ReservationAccommodationPicker categories={categoriesFor(policy)} options={options} stay={stay}
      selection={selection} onChangeQuantity={changeQuantity} />)}
    {!closed && steps.step === 1 && stay && !isWholeResort && <>
      {(['activity', 'addon'] as const).map(category => {
        const items = (policy.catalog?.addons ?? []).filter(a =>
          (a.category ?? 'addon') === category &&
          ((a.enabled && (!a.rooms.length || a.rooms.some(id => quantities[id]))) || extras[a.id]));
        if (!items.length) return null;
        return <fieldset key={category} className="grid gap-3">
          <legend className="mb-2 font-medium">{category === 'activity' ? 'Activities' : 'Add-ons'} · Optional</legend>
          {items.map(a => {
            const saved = reservation?.adjustments?.find(line => line.addonId === a.id);
            const basis = saved?.basis ?? a.basis;
            const unit = basis.replace('-', ' per ');
            const limit = a.enabled ? a.limit : reservation?.selection?.extras?.[a.id];
            return <div key={a.id}>
              <Field label={(saved?.label ?? a.name) + ' · ' + formatMoney(saved?.amount ?? a.amount) + ' per ' + unit + ' · max ' + limit}
                inputMode="numeric" value={String(extras[a.id] ?? '')} set={v => {
                  if (!/^\d{0,3}$/.test(v)) return;
                  const next = { ...extras };
                  if (Number(v)) next[a.id] = Number(v);
                  else delete next[a.id];
                  setExtras(next);
                  setError('');
                }} />
              {a.description && <p className={s.note}>{a.description}</p>}
              {!a.enabled && <p className={s.note}>Retired item. Reduce the quantity or clear it to remove.</p>}
            </div>;
          })}
        </fieldset>;
      })}
      {(!!policy.catalog?.promotions.length || !!code) && <Field label="Promotion code" value={code} set={v=>setCode(v.toUpperCase())}/>}
      {price?.adjustments?.map((a,i)=><p className={s.note} key={i}>{a.label} · {formatMoney(a.total)}</p>)}
      {!reservation && !proposal && permissions.includes('reservations.edit') && options.map(({ type, eligible, quantity, available }) => {
        if (!eligible || available !== quantity || quantity >= type.capacity) return null;
        const move = suggestMove(type, begins(stay), ends(stay) + (type.cleaning ?? 0), reservations);
        if (!move) return null;
        const line = reservations.find(r => r.reference === move.reference)?.units.find(l => l.lineId === move.lineId);
        const label = move.reference + ' · ' + unitName(type, line?.assignment?.unitId) + ' → ' + unitName(type, move.target);
        return <div key={type.id}>
          <p>Free one {type.name} by moving a future stay</p>
          <p>{label}</p>
          <Button variant="outline" onPress={() => {
            approve({ scope, type: type.id, move, label });
            changeQuantity(type.id, 1, quantity + 1);
          }}>Approve move and add unit</Button>
        </div>;
      })}
      {proposal && <p>Move on save · {proposal.label}</p>}
      {!reservation && selected.map(({ type, quantity, name }) => {
        const free = freeUnits(type, begins(stay), ends(stay) + (type.cleaning ?? 0), working);
        const lines = typeof assigned === 'string' ? [] : assigned.filter(l => l.type === type.id);
        return type.physical && Array.from({ length: quantity }, (_, i) => {
          const values = picks[type.id] ?? [];
          const current = lines[i]?.assignment;
          return <Choice key={type.id + i} label={name + ' · Unit ' + (i + 1)}
            options={{ auto: current && !values[i] ? 'Automatic · ' + current.name : 'Automatic',
              ...Object.fromEntries(free.filter(u => !values.includes(u.id) || values[i] === u.id).map(u => [u.id, u.name])) }}
            value={values[i] || 'auto'} set={value => {
              const next = Array.from({ length: quantity }, (_, j) => j === i ? value === 'auto' ? '' : value : values[j] ?? '');
              choose({ scope, picks: { ...picks, [type.id]: next } });
              setError('');
            }} />;
        });
      })}
    </>}
    {steps.step === 2 && <>
      <h3>Guest details</h3>
      {lookup && <GuestPicker profiles={profiles} contact={guest} selected={d.guestId} separate={d.separateGuest}
        choose={item => update({ guestId: item?.id, separateGuest: false, name: item?.name ?? '',
          email: item?.email ?? '', phone: item?.phone ?? '' })}
        onSeparate={() => update({ separateGuest: true })} />}
      {reservation && <p className={s.note}>Contact changes apply to this booking only.</p>}
      <ReservationGuestFields guest={d} onChange={patch => update('name' in patch ? patch : { ...patch, separateGuest: false })} />
      {!reservation && permissions.includes('reservations.notes.view') && permissions.includes('reservations.notes.manage') && (
        <TextField value={d.note} onChange={note => update({ note })}>
          <Label>Reservation note (optional, staff only)</Label>
          <TextArea rows={2} maxLength={2000} fullWidth />
        </TextField>
      )}
    </>}
    {steps.step === 3 && <Review edit={steps.edit} sections={[
      ['Stay details', staySummary, closed],
      ['Spaces', <>{spaces}
        {price && <PriceBreakdown quote={price} />}
        {!!extension && <p>Hold the extension for 10 minutes. Verify {formatMoney(extension)} in Reservations → Requests to confirm the new checkout.</p>}
        {typeof assigned !== 'string' && <p>{assigned.map(l => assignmentLabel(l, rooms)).filter(Boolean).join(', ')}</p>}
        {proposal && <p>Reassign on save · {proposal.label}</p>}</>, closed],
      ['Guest details', <>{[guest.name, guest.email, guest.phone].filter(Boolean).join(' · ')}
        {d.note.trim() && <p>Staff note · {d.note}</p>}</>],
    ]} />}
  </StaffDialog>;
}
