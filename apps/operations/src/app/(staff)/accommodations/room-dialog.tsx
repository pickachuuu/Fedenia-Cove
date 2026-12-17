'use client';

import { useState } from 'react';
import { useStore } from 'zustand';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { parseDate } from '@internationalized/date';
import { StayDateRange } from '../../../features/reservations/stay-date-range';
import { addDays, availableUnits, formatDate, type RoomBlock } from '../../../features/reservations/preview-data';
import { Button } from '@heroui/react/button';
import { Switch } from '@heroui/react/switch';
import { StayTimeField } from '../../../features/reservations/stay-time-field';
import { Choice } from '../../../features/reservations/choice';
import { categoriesFor, categoryId, hasCustomCleaning, hasCustomHours, type ResortPolicy, clockTime, ratesFor, compactAccommodationName, defaultPolicy, formatMoney, parseDepositAmount,
  rateLabels, readTime, validateRates, type AccommodationType, type Reservation, type Rate, type RateKind } from '../../../features/reservations/preview-data';
import { validateRoom } from '../../../features/reservations/room-inventory';
import { Field, Review, StaffDialog, useDraft, useSteps, Confirmation } from '../../../components/dialogs/dialog';
import s from '../../../components/dialogs/dialog.module.css';

export type Editor = { kind: 'room'; room?: AccommodationType } | { kind: 'block' }
  | { kind: 'release'; room: AccommodationType; block: RoomBlock };

type Save = ReturnType<typeof useReservationPreview>['save'];

export function RoomDialog({ editor, close, onAdded }: { editor: Editor; close(): void; onAdded(): void }) {
  const { workspace, save: send, showSaveNotice } = useReservationPreview();
  const [saveChange] = useState(() => send);
  const { rooms, startDate: today, reservations } = useStore(workspace);
  const policy = useStore(workspace, state => state.policy ?? defaultPolicy);
  const save: Save = async change => {
    const error = await saveChange(change);
    if (error) return error;
    if (editor.kind === 'room' && !editor.room) onAdded();
    close();
    showSaveNotice(editor.kind === 'room' ? editor.room ? 'Changes saved' : 'Space added'
      : editor.kind === 'block' ? 'Room block saved' : editor.block.arrival > today ? 'Room block cancelled' : 'Rooms reopened');
    return undefined;
  };
  const props = { rooms, reservations, today, close, save };
  if (editor.kind === 'room') return <SpaceEditor {...props} room={editor.room} policy={policy} />;
  if (editor.kind === 'block') return <BlockUnits {...props} />;
  const { room, block } = editor;
  const title = block.arrival > today ? 'Cancel block' : 'Reopen rooms';
  return <Confirmation icon="spaces" title={title} subtitle={compactAccommodationName(room.name)} action={title} cancel="Keep block"
    close={close} save={() => save({ kind: 'release', id: room.id, blockId: block.id })}>
    <p>Release {block.units} {block.units === 1 ? 'unit' : 'units'} for booking from {formatDate(block.arrival < today ? today : block.arrival)} until {formatDate(block.departure)}?</p>
    <p className={s.note}>Reason for block · {block.reason}</p>
  </Confirmation>;
}

function Toggle({ label, value, set }: { label: string; value: boolean; set(next: boolean): void }) {
  return <Switch isSelected={value} onChange={set} aria-label={label}>
    <Switch.Content className="min-h-10 w-full">
      <Switch.Control><Switch.Thumb /></Switch.Control>{label}
    </Switch.Content>
  </Switch>;
}

const kinds = Object.keys(rateLabels) as RateKind[];
const blankRate = () => ({ price: '', start: '08:00', end: '17:00', hours: '1' });
function spaceDraft(policy: ResortPolicy, room?: AccommodationType) {
  const first = categoriesFor(policy).find(item => !item.archived);
  const initial = {
    name: '', category: first?.id ?? 'new', units: '1', occupancy: '2',
    selected: [first?.facility ? 'day' : 'overnight'] as RateKind[],
    rates: { overnight: blankRate(), day: blankRate(), hourly: blankRate(), fixed: blankRate() },
    customHours: false, start: clockTime(policy.start), end: clockTime(policy.end),
    nights: '1', customCleaning: false, cleaning: String(policy.cleaning),
  };

  if (!room) return initial;
  const plans = ratesFor(room);
  const rates = { ...initial.rates };
  let start = clockTime(policy.start);
  let end = clockTime(policy.end);
  for (const plan of plans) {
    const rate = { ...blankRate(), price: (plan.price / 100).toFixed(2) };
    if ('hours' in plan) rate.hours = String(plan.hours);
    else if (plan.kind === 'overnight') {
      start = clockTime(plan.start);
      end = clockTime(plan.end);
    } else {
      rate.start = clockTime(plan.start);
      rate.end = clockTime(plan.end);
    }
    rates[plan.kind] = rate;
  }
  return {
    name: compactAccommodationName(room.name), category: categoryId(room), units: String(room.capacity),
    occupancy: String(room.occupancy), selected: plans.map(plan => plan.kind), rates, start, end,
    customHours: hasCustomHours(room), nights: String(room.minimumNights ?? 1),
    customCleaning: hasCustomCleaning(room), cleaning: String(room.cleaning ?? policy.cleaning),
  };
}

function SpaceEditor({ rooms, room, reservations, today, policy, close, save }: {
  policy: ResortPolicy; save: Save; close(): void;
  rooms: AccommodationType[]; room?: AccommodationType; reservations: Reservation[]; today: string;
}) {
  const steps = useSteps(!!room);
  const { draft: d, update, form } = useDraft({ ...spaceDraft(policy, room), categoryName: '', facility: false });
  const categories = categoriesFor(policy).filter(item => !item.archived || (room && item.id === categoryId(room)));
  const newCategory = { name: d.categoryName.trim().replace(/\s+/g, ' '), facility: d.facility };
  const category = categories.find(item => item.id === d.category) ?? newCategory;
  const allowed = kinds.filter(kind => !category.facility || kind !== 'overnight');
  const overnight = d.selected.includes('overnight');
  const cleaning = d.customCleaning ? Number(d.cleaning) : policy.cleaning;
  const start = d.customHours ? d.start : clockTime(policy.start);
  const end = d.customHours ? d.end : clockTime(policy.end);
  const rates = d.selected.map((kind): Rate => {
    const rate = d.rates[kind];
    const price = parseDepositAmount(rate.price) ?? 0;
    if (kind === 'overnight') return { kind, price, start: readTime(start), end: readTime(end) };
    if (kind === 'day') return { kind, price, start: readTime(rate.start), end: readTime(rate.end) };
    return { kind, price, hours: Number(rate.hours) };
  });

  const values = {
    category: d.category, name: room && d.name.trim() === compactAccommodationName(room.name) ? room.name : d.name.trim(),
    capacity: Number(d.units), occupancy: Number(d.occupancy), rates, cleaning,
    customHours: overnight && d.customHours, customCleaning: d.customCleaning,
    minimumNights: overnight ? Number(d.nights) : 1,
    nightlyPrice: rates.find(rate => rate.kind === 'overnight')?.price ?? 0,
  };
  function chooseCategory(id: string, customFacility = d.facility) {
    const facility = id === 'new' ? customFacility : categories.find(item => item.id === id)?.facility;
    const selection = facility ? d.selected.filter(kind => kind !== 'overnight') : d.selected;
    update({ category: id, facility: customFacility, selected: selection.length ? selection : ['day'] });
  }
  function validate(index: number) {
    if (index === 0) {
      const name = d.name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!name) return 'Enter a space name.';
      if (d.category === 'new') {
        if (!newCategory.name) return 'Enter a category name.';
        const existing = categoriesFor(policy).find(item => item.name.toLowerCase() === newCategory.name.toLowerCase());
        if (existing) return existing.archived ? 'Restore this archived category in Settings.' : 'This category already exists. Choose it from the list.';
      } else if (!categories.some(item => item.id === d.category)) return 'Choose a category.';
      if (rooms.some(other => other.id !== room?.id && compactAccommodationName(other.name).toLowerCase() === name)) return 'That space name already exists.';
      if (![d.units, d.occupancy].every(n => Number.isInteger(+n) && +n >= 1 && +n <= 999)) return 'Enter 1 to 999 units and guests per unit.';
    }
    if (index === 1) return validateRates(rates.map(rate => rate.kind === 'overnight'
      ? { ...rate, start: policy.start, end: policy.end } : rate), policy.cleaning);
    if (index === 2) {
      if (overnight && (!Number.isInteger(+d.nights) || +d.nights < 1 || +d.nights > 365)) return 'Choose a minimum stay of 1 to 365 nights.';
      if (d.customCleaning && !d.cleaning.trim()) return 'Enter the cleaning time in minutes.';
      return validateRoom({ ...room, ...values, id: room?.id ?? 'new', facility: category.facility }, rooms, reservations, today);
    }
  }
  return <StaffDialog icon="spaces" title={room ? 'Edit space' : 'Add space'} close={close}
    save={() => save({ kind: 'room', id: room?.id, ...values, newCategory: d.category === 'new' ? newCategory : undefined })} form={form} action={room ? 'Save changes' : 'Add space'}
    steps={{ ...steps, labels: ['Details', 'Rates', 'Rules', 'Review'], validate }}>
    {steps.step === 0 && <>
      <h3>Space details</h3>
      <div className={s.pair}>
        <Field label="Name" validate={value => value.trim() ? undefined : 'Enter a space name.'} maxLength={60} placeholder="Garden suite" value={d.name} set={name => update({ name })} />
        <Choice popoverClassName={s.choiceMenu} label="Category" value={d.category} set={chooseCategory} options={{ ...Object.fromEntries(categories.map(item => [item.id, item.name])), new: 'New category' }} />
        {d.category === 'new' && <>
          <Field label="Category name" value={d.categoryName} set={categoryName => update({ categoryName })} maxLength={48} />
          <Choice label="Booking type" popoverClassName={s.choiceMenu} options={{ stay: 'Accommodation', facility: 'Facility' }}
            value={d.facility ? 'facility' : 'stay'} set={value => chooseCategory('new', value === 'facility')} />
        </>}
        <Field label="Number of units" type="number" min={1} max={999} value={d.units} set={units => update({ units })} />
        <Field label="Max guests per unit" type="number" min={1} max={999} value={d.occupancy} set={occupancy => update({ occupancy })} />
      </div>
      {category.facility && <p className={s.note}>Facilities use timed rates and do not count toward sleeping capacity.</p>}
    </>}
    {steps.step === 1 && <>
      <h3>Rates</h3>
      {d.selected.map((kind, i) => {
        const rate = d.rates[kind];
        function change(patch: Partial<typeof rate>) { update({ rates: { ...d.rates, [kind]: { ...rate, ...patch } } }); }
        return <div className={i ? s.group : s.fields} key={kind}>
          <div className={s.pair}>
            <Choice popoverClassName={s.choiceMenu} label="Rate type" options={Object.fromEntries(allowed.filter(k => k === kind || !d.selected.includes(k)).map(k => [k, rateLabels[k]]))}
              value={kind} set={value => update({ selected: d.selected.map(k => k === kind ? value as RateKind : k) })} />
            <Field label={kind === 'hourly' ? 'Price per hour (₱)' : kind === 'overnight' ? 'Price per night (₱)' : 'Price per visit (₱)'}
              inputMode="decimal" validate={value => parseDepositAmount(value) ? undefined : 'Enter a positive price with up to two decimal places.'} placeholder="0.00" value={rate.price} set={price => change({ price })} />
          </div>
          {kind === 'day' && <div className={s.pair}>
            <StayTimeField label="Starts" initial={rate.start} onChange={value => change({ start: value.slice(0, 5) })} />
            <StayTimeField label="Ends" initial={rate.end} onChange={value => change({ end: value.slice(0, 5) })} />
          </div>}
          {(kind === 'hourly' || kind === 'fixed') && <Field label={kind === 'hourly' ? 'Minimum hours' : 'Duration in hours'}
            type="number" min={1} max={24} value={rate.hours} set={hours => change({ hours })} />}
          {d.selected.length > 1 && <Button className="justify-self-start" type="button" size="sm" variant="outline"
            onPress={() => update({ selected: d.selected.filter(k => k !== kind) })}>Remove rate</Button>}
        </div>;
      })}
      {allowed.length > d.selected.length && <Button className="justify-self-start" type="button" variant="outline"
        onPress={() => update({ selected: [...d.selected, allowed.find(k => !d.selected.includes(k))!] })}>Add another rate</Button>}
    </>}
    {steps.step === 2 && <>
      <h3>Availability rules</h3>
      {overnight && <>
        <Field label="Minimum nights" type="number" min={1} max={365} value={d.nights} set={nights => update({ nights })} />
        <Toggle label="Custom overnight times" value={d.customHours} set={customHours => update({ customHours })} />
        {d.customHours ? <div className={s.pair}>
          <StayTimeField label="Check-in" initial={d.start} onChange={value => update({ start: value.slice(0, 5) })} />
          <StayTimeField label="Checkout" initial={d.end} onChange={value => update({ end: value.slice(0, 5) })} />
        </div> : <p className={s.note}>Resort defaults · {start} check-in · {end} checkout</p>}
      </>}
      <Toggle label="Custom cleaning time" value={d.customCleaning} set={customCleaning => update({ customCleaning })} />
      {d.customCleaning ? <Field label="Cleaning time (minutes)" type="number" min={0} max={1440} value={d.cleaning} set={cleaning => update({ cleaning })} />
        : <p className={s.note}>Resort default · {cleaning} minutes after each stay</p>}
    </>}
    {steps.step === 3 && <Review edit={steps.edit} sections={[
      ['Space details', d.name + ' · ' + category.name + ' · ' + d.units + ' × ' + d.occupancy + ' guests'],
      ['Rates', rates.map(rate => <p key={rate.kind}>{rateLabels[rate.kind]} · {formatMoney(rate.price)}
        {rate.kind === 'day' && ' · ' + clockTime(rate.start) + ' – ' + clockTime(rate.end)}
        {'hours' in rate && (rate.kind === 'hourly' ? ' / hour · Minimum ' : ' · ') + rate.hours + ' h'}</p>)],
      ['Availability rules', <>{overnight && <p>{start} check-in · {end} checkout · Minimum nights {d.nights}</p>}{cleaning} minutes for cleaning</>],
    ]} />}
  </StaffDialog>;
}

function BlockUnits({ today, rooms, reservations, close, save }: {
  close(): void; save: Save;
  today: string; rooms: AccommodationType[]; reservations: Reservation[];
}) {
  const { draft, update, form } = useDraft({
    id: rooms[0]?.id ?? '', status: 'maintenance', arrival: today, departure: addDays(today, 1), units: '1', reason: '',
  });
  const { arrival, departure } = draft;
  const room = rooms.find(item => item.id === draft.id);
  const valid = arrival >= today && departure > arrival;
  const available = valid && room ? availableUnits(room, { arrival, departure }, reservations, undefined, true) : 0;
  return <StaffDialog icon="maintenance" title="Block units" action="Block units" form={form} close={close}
    save={async () => !valid ? 'Choose a valid start date and a later reopening date.' : !room ? 'Choose a space.' :
      save({ kind: 'block', id: room.id, block: { arrival, departure, units: Number(draft.units),
        kind: draft.status === 'out' ? 'out' : 'maintenance', reason: draft.reason.trim() } })}>
    <Choice label="Room or facility" popoverClassName={s.choiceMenu} value={draft.id} set={id => update({ id })}
      options={Object.fromEntries(rooms.map(item => [item.id, compactAccommodationName(item.name)]))} />
    <StayDateRange block minimumDate={parseDate(today)} isDisabled={form.pending}
      value={arrival && departure ? { start: parseDate(arrival), end: parseDate(departure) } : null}
      onChange={range => update({ arrival: range?.start.toString() ?? '', departure: range?.end.toString() ?? '' })} />
    <div className={s.pair}>
      <Choice label="Status" popoverClassName={s.choiceMenu} value={draft.status} set={status => update({ status })}
        options={{ maintenance: 'Under maintenance', out: 'Out of service' }} />
      <Field label="Units to block" value={draft.units} set={units => update({ units })} inputMode="numeric"
        validate={v => Number.isInteger(+v) && +v > 0 && +v <= available ? undefined : available ? 'Choose 1 to ' + available + ' units.' : 'No units available.'} />
    </div>
    <p className={s.note} aria-live="polite">{valid ? available + ' available throughout these dates.' : 'Choose a later reopening date.'}</p>
    <Field label="Reason" value={draft.reason} set={reason => update({ reason })} placeholder="Air conditioning repair"
      maxLength={100} validate={v => v.trim() ? undefined : 'Enter a reason for the block.'} />
  </StaffDialog>;
}
