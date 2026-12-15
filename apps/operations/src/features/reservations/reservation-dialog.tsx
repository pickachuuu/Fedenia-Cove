'use client';

import { bookingPlans, planKey, visitStay } from './booking-rates';
import { StayTimeField } from './stay-time-field';
import { Choice } from './choice';
import { defaultPolicy, type ResortPolicy, resortSchedule, nights, overnight, clockTime, duration, matchesRate, ratesFor, sameSchedule, scheduleLabel } from './preview-data';
import { Button } from '@heroui/react/button';
import { DateField } from '@heroui/react/date-field';
import { DateRangePicker } from '@heroui/react/date-range-picker';
import { FieldError } from '@heroui/react/field-error';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { Modal } from '@heroui/react/modal';
import { RangeCalendar } from '@heroui/react/range-calendar';
import { TextField } from '@heroui/react/textfield';
import { TimeField } from '@heroui/react/time-field';
import { parseDate, Time, type CalendarDate } from '@internationalized/date';
import { useId, useState, type FormEvent } from 'react';
import { type AccommodationType, amountReceived, availableUnits, compactAccommodationName, formatDate, formatMoney, isClosedBooking,
  parseDepositAmount, quantitiesForUnits, quoteStay, resortCapacity, categoriesFor, exclusiveProblem, wholeResortLabel,
  type AccommodationId, type Quantities, type Reservation, type Stay, type WholeResortTerms } from './preview-data';
import { ReservationAccommodationPicker } from './reservation-accommodation-picker';
import dialog from './reservation-dialog.module.css';
import { readReservationGuest, ReservationGuestFields } from './reservation-guest-fields';
import styles from './reservation-stay.module.css';
import type { ReservationDraft } from './workspace';

type DateRange = { start: CalendarDate; end: CalendarDate };

function toStay({ start, end }: DateRange): Stay {
  return { arrival: start.toString(), departure: end.toString() };
}

function StayDateRange({ minimumDate, isDisabled, value, onChange }: {
  minimumDate?: CalendarDate;
  isDisabled: boolean;
  value: DateRange | null;
  onChange(value: DateRange | null): void;
}) {
  return (
    <DateRangePicker value={value} onChange={onChange} minValue={minimumDate} isRequired isDisabled={isDisabled}
      validate={(range) => range && range.start.compare(range.end) >= 0 ? 'Check-out must be after check-in.' : null}>
      <Label>Check-in and check-out</Label>
      <DateField.Group fullWidth>
        <DateField.InputContainer>
          <DateField.Input slot="start">
            {(segment) => <DateField.Segment segment={segment} />}
          </DateField.Input>
          <DateRangePicker.RangeSeparator />
          <DateField.Input slot="end">
            {(segment) => <DateField.Segment segment={segment} />}
          </DateField.Input>
        </DateField.InputContainer>
        <DateField.Suffix>
          <DateRangePicker.Trigger aria-label="Choose stay dates">
            <DateRangePicker.TriggerIndicator />
          </DateRangePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <FieldError />
      <DateRangePicker.Popover placement="bottom start">
        <RangeCalendar aria-label="Stay dates">
          <RangeCalendar.Header>
            <RangeCalendar.YearPickerTrigger>
              <RangeCalendar.YearPickerTriggerHeading />
              <RangeCalendar.YearPickerTriggerIndicator />
            </RangeCalendar.YearPickerTrigger>
            <RangeCalendar.NavButton slot="previous" />
            <RangeCalendar.NavButton slot="next" />
          </RangeCalendar.Header>
          <RangeCalendar.Grid>
            <RangeCalendar.GridHeader>
              {(day) => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
            </RangeCalendar.GridHeader>
            <RangeCalendar.GridBody>
              {(date) => <RangeCalendar.Cell date={date} />}
            </RangeCalendar.GridBody>
          </RangeCalendar.Grid>
          <RangeCalendar.YearPickerGrid>
            <RangeCalendar.YearPickerGridBody>
              {({ year }) => <RangeCalendar.YearPickerCell year={year} />}
            </RangeCalendar.YearPickerGridBody>
          </RangeCalendar.YearPickerGrid>
        </RangeCalendar>
      </DateRangePicker.Popover>
    </DateRangePicker>
  );
}

export function ReservationDialog({ policy = defaultPolicy, temporary, rooms, propertyDate, reservations, reservation, onCancel, onSave }: {
  policy?: ResortPolicy;
  rooms: AccommodationType[];
  propertyDate: string;
  reservations: Reservation[];
  reservation?: Reservation;
  onCancel(): void;
  temporary?: boolean;
  onSave(draft: ReservationDraft): Promise<string | undefined>;
}) {
  const descriptionId = useId();
  const accommodationId = useId();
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
  const [quantities, setQuantities] = useState<Quantities>(() => reservation && !reservation.wholeResort ? quantitiesForUnits(reservation.units) : {});
  const [arrivalTime, setArrivalTime] = useState<Time | null>(() => {
    const minutes = reservation?.expectedArrivalMinutes;
    return minutes === undefined ? null : new Time(Math.floor(minutes / 60), minutes % 60);
  });
  const [error, setError] = useState('');
  const closed = reservation && isClosedBooking(reservation.status);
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
  const options = isWholeResort ? [] : inventory.flatMap((type) => {
    const rate = ratesFor(type).find(rate => planKey(rate) === planKey(plan));
    const original = reservation && !reservation.wholeResort && bookedTypes.has(type.id) && key === initial;
    if (!rate && !original) return [];
    const originalTime = original && stay && sameSchedule(reservation, stay)
      && reservation.arrival === stay.arrival && reservation.departure === stay.departure;
    const minimum = plan.kind === 'overnight' ? type.minimumNights ?? 1 : 0;
    const eligible = originalTime || (rate && stay && matchesRate(rate, stay) && nights(stay) >= minimum);
    return [{
      type, rate,
      name: compactAccommodationName(type.name),
      quantity: quantities[type.id] ?? 0,
      available: closed || !stay ? null : eligible ? availableUnits(type, stay, reservations, reservation?.reference) : 0,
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
    ? quoteStay(stay, Number(guestCount), quantities, reservations, reservation, terms, rooms, policy) : null;
  const message = error || (!conflict && quote && 'error' in quote ? quote.error : '');
  const price = quote && 'total' in quote ? quote : null;
  const received = reservation ? amountReceived(reservation) : 0;
  const hasSelection = isWholeResort || roomCount > 0;
  const total = price?.total ?? (closed && reservation ? reservation.total : hasSelection ? null : 0);
  const depositDue = price ? Math.max(0, price.deposit - received) : hasSelection ? null : 0;
  const totalLabel = total === null ? '—' : formatMoney(total);
  const depositLabel = closed ? 'Not applicable' : depositDue === null ? '—' : formatMoney(depositDue);

  function changeQuantity(id: AccommodationId, delta: number, available: number | null) {
    setQuantities((current) => {
      const next = (current[id] ?? 0) + delta;
      if (next < 0 || (delta > 0 && (available === null || next > available))) return current;
      return { ...current, [id]: next };
    });
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict) return;
    const form = new FormData(event.currentTarget);
    const guest = readReservationGuest(form);

    if (!guest.name || !stay || !hasSelection || (isWholeResort && !terms) || (holdDate && !holdValue)) {
      if (!guest.name) setError('Enter the lead guest’s name.');
      else if (!stay) setError(timed ? 'Choose a date, start time and 1–24 whole hours.' : 'Choose a check-in date and a later check-out date.');
      else if (isWholeResort && !terms) setError('Enter a package total and deposit in pesos, with up to two decimal places.');
      else if (holdDate && !holdValue) setError('Enter a valid hold expiry.');
      else setError('Choose at least one unit.');
      return;
    }

    const problem = await onSave({
      ...stay,
      guest,
      partySize: Number(guestCount),
      quantities: isWholeResort ? {} : quantities,
      wholeResort: terms,
      expectedArrivalMinutes: closed && reservation ? reservation.expectedArrivalMinutes : timed ? stay.schedule?.start : arrivalTime ? arrivalTime.hour * 60 + arrivalTime.minute : undefined,
    });
    if (problem) setError(problem);
  }

  return (
    <Modal.Backdrop isOpen isDismissable={false} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className={styles.dialog} aria-describedby={descriptionId}>
          <Form onSubmit={submit} className={`${dialog.form} ${styles.form}`}>
            <Modal.Header className={dialog.header}>
              <Modal.Heading>{reservation ? 'Edit reservation' : 'New reservation'}</Modal.Heading>
              <p id={descriptionId} className="text-sm text-muted">
                {reservation ? `${reservation.guest.name} · ${reservation.reference}` : temporary ? 'Temporary booking. Use sample guest details.' : 'Use sample guest details. Changes are shared with staff.'}
                {closed ? <span className="block">Stay details are read-only for this reservation.</span> : null}
              </p>
            </Modal.Header>
            <Modal.Body className={styles.body}>
              <div className={styles.columns}>
                <div className={`${dialog.fields} ${styles.fields}`}>
                  {!closed && <Choice label="Booking type" value={mode} options={{
                    ...(!rooms.length || rooms.some(item => !item.facility) ? { stay: 'Accommodation' } : {}),
                    ...(rooms.some(item => item.facility) ? { facility: 'Facility' } : {}),
                    ...(wholeResortCapacity || mode === 'exclusive' ? { exclusive: 'Entire resort · Overnight' } : {}),
                    ...(dayPackage || savedDay ? { event: 'Entire resort · Day use' } : {}),
                  }} set={value => {
                    if (value === mode) return;
                    setMode(value);
                    setKey('');
                    const nextItems = rooms.filter(item => !!item.facility === (value === 'facility'));
                    setHours(String(Math.min(24, ...nextItems.flatMap(ratesFor).flatMap(rate => rate.kind === 'hourly' ? [rate.hours] : []))));
                    setQuantities({});
                    setPackageTotal(undefined);
                    setPackageDeposit(undefined);
                    setHoldUntil('');
                    setError('');
                  }} />}
                  {!isWholeResort && !closed && choices.size > 1 && <Choice label="Stay rate" value={planKey(plan)}
                    options={Object.fromEntries([...choices.keys()].map(label => [label, label]))}
                    set={value => { setKey(value); setQuantities({}); setError(''); }} />}
                  {timed ? <>
                    <label>Visit date<Input type="date" value={visitDate} disabled={closed} min={reservation ? undefined : propertyDate}
                      onChange={event => { setVisitDate(event.target.value); setError(''); }} /></label>
                    {!isWholeResort && plan.kind !== 'day' && <div className={styles.packageAmounts}>
                      <StayTimeField label="Start time" initial={time} disabled={closed}
                        onChange={value => { setTime(value); setError(''); }} />
                      {plan.kind === 'hourly' && <label>Hours<Input type="number" min={1} max={24} value={hours} disabled={closed}
                        onChange={event => { setHours(event.target.value); setError(''); }} /></label>}
                    </div>}
                    <p className={styles.optionMeta} aria-live="polite">{stay ? scheduleLabel(stay) + (stay.departure !== stay.arrival ? ' next day' : '') : 'Select a valid visit time.'}</p>
                  </> : <StayDateRange minimumDate={reservation ? undefined : today} isDisabled={closed ?? false}
                    value={dates} onChange={(next) => {
                    setDates(next);
                    setError('');
                  }} />}
                  {!timed && (choices.size === 1 || isWholeResort || closed) && stay && <p className={styles.optionMeta}>{scheduleLabel(stay)}</p>}
                  <div className={styles.stayFields} data-cancelled={closed || undefined}>
                    <TextField name="guests" type="number" value={guestCount} isRequired isDisabled={closed} onChange={(value) => {
                      setGuestCount(value);
                      setError('');
                    }}>
                      <Label>Guests</Label>
                      <Input className={styles.stayControl} min={1} />
                      <FieldError />
                    </TextField>
                    {!closed && !timed ? (
                      <TimeField value={arrivalTime} onChange={setArrivalTime} hourCycle={12} granularity="minute" fullWidth>
                        <Label>Expected arrival <span className={dialog.optional}>(optional)</span></Label>
                        <TimeField.Group className={styles.stayControl} fullWidth>
                          <TimeField.Input>
                            {(segment) => <TimeField.Segment segment={segment} />}
                          </TimeField.Input>
                          {arrivalTime ? (
                            <TimeField.Suffix>
                              <Button type="button" size="sm" variant="ghost" aria-label="Clear expected arrival"
                                className={dialog.clearTime} onPress={() => setArrivalTime(null)}>
                                Clear
                              </Button>
                            </TimeField.Suffix>
                          ) : null}
                        </TimeField.Group>
                        <FieldError />
                      </TimeField>
                    ) : null}
                  </div>
                  <ReservationGuestFields guest={reservation?.guest} />
                </div>
                <section className={styles.rooms} aria-labelledby={accommodationId}>
                  <div className={styles.roomsHeader}>
                    <h3 className={styles.roomsHeading} id={accommodationId}>{isWholeResort ? 'Exclusive use' : mode === 'facility' ? 'Facilities' : 'Accommodation'}</h3>
                    {!closed && !isWholeResort ? (
                      <ReservationAccommodationPicker key={mode + key} categories={categoriesFor(policy)} options={options} stay={stay} selection={selection} onChangeQuantity={changeQuantity} />
                    ) : null}
                  </div>
                  {isWholeResort && !closed ? (
                    <div className={styles.packageFields}>
                      {stay ? (
                        <p className={styles.exclusiveAvailability} data-conflict={Boolean(conflict)} aria-live="polite">
                          {conflict ?? 'Available for exclusive use. All rooms and facilities will be blocked for this period.'}
                        </p>
                      ) : null}
                      <details className={styles.optionMeta}>
                        <summary>Included inventory · {unitCount} {unitCount === 1 ? 'unit' : 'units'}</summary>
                        {rooms.map(item => <p key={item.id}>{item.capacity} × {compactAccommodationName(item.name)}</p>)}
                      </details>
                      <div className={styles.packageAmounts}>
                        <TextField name="packageTotal" value={packageTotal} isRequired onChange={(value) => { setPackageTotal(value); setError(''); }}>
                          <Label>Package total (₱)</Label><Input inputMode="decimal" /><FieldError />
                        </TextField>
                        <TextField name="packageDeposit" value={packageDeposit} isRequired onChange={(value) => { setPackageDeposit(value); setError(''); }}>
                          <Label>Required deposit (₱)</Label><Input inputMode="decimal" /><FieldError />
                        </TextField>
                      </div>
                      <p className={styles.optionMeta}>{depositAmount === 0 ? 'Zero deposit confirms the booking immediately.' :
                        'Adjust the quote as agreed. Without an expiry, a pending booking holds all inventory until confirmed or cancelled.'}</p>
                      {canSetHold ? (
                        <TextField name="holdUntil" type="datetime-local" value={holdUntil} onChange={(value) => { setHoldUntil(value); setError(''); }}>
                          <Label>Hold expires (Manila time, optional)</Label><Input /><FieldError />
                        </TextField>
                      ) : null}
                    </div>
                  ) : null}
                  <div className={styles.summary} aria-live="polite">
                    <p className={styles.summaryHeading}>{isWholeResort ? mode === 'event' ? `Day use · Up to ${dayPackage?.guests ?? reservation?.partySize} guests` : `${wholeResortLabel} · Sleeps ${wholeResortCapacity}` : selection}</p>
                    {selected.length ? (
                      <ul className={styles.selectedRooms} role="list" aria-label="Selected rooms">
                        {selected.map(({ type, name, quantity }) => (
                          <li key={type.id}>
                            <span>{name}</span>
                            <span className={styles.selectedQuantity}>× {quantity}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <dl className={styles.quote}>
                      {reservation && price && price.total !== reservation.total ? (
                        <div><dt>Previous stay total</dt><dd>{formatMoney(reservation.total)}</dd></div>
                      ) : null}
                      <div><dt>Stay total</dt><dd>{totalLabel}</dd></div>
                      {received > 0 ? <div><dt>{price && received > price.deposit ? 'Payments received' : 'Deposit received'}</dt><dd>{formatMoney(received)}</dd></div> : null}
                      <div className={styles.depositDue}>
                        <dt>Deposit due</dt>
                        <dd>{depositLabel}</dd>
                      </div>
                      {price && received > price.total ? <div><dt>Overpayment</dt><dd>{formatMoney(received - price.total)}</dd></div> : null}
                    </dl>
                  </div>
                  {message ? <p role="status" className={styles.validation}>{message}</p> : null}
                </section>
              </div>
            </Modal.Body>
            <Modal.Footer className={styles.footer}>
              <Button variant="secondary" onPress={onCancel}>Cancel</Button>
              <Button type="submit" isDisabled={!!conflict}>{reservation ? 'Save changes' : 'Create reservation'}</Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
