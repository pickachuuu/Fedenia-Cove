'use client';

import { Dropdown } from '@heroui/react/dropdown';
import { Switch } from '@heroui/react/switch';
import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { StayTimeField } from '../../../features/reservations/stay-time-field';
import { Choice } from '../../../features/reservations/choice';
import { Modal } from '@heroui/react/modal';
import { TextField } from '@heroui/react/textfield';
import { toast } from '@heroui/react/toast';
import { useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import {
  defaultPolicy, formatArrivalTime, hasCustomCleaning, hasCustomHours, rateLabels, ratesFor, overnight, type Rate, type RateKind, clockTime, readTime, addDays, availableUnits, compactAccommodationName, formatDate, parseDepositAmount, readDate,
  type AccommodationType, type RoomBlock,
} from '../../../features/reservations/preview-data';
import { validateRoom } from '../../../features/reservations/room-inventory';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import dialog from '../../../features/reservations/reservation-dialog.module.css';
import styles from './accommodations-layout.module.css';

export type Editor = { kind: 'room'; room?: AccommodationType } | { kind: 'block' }
  | { kind: 'release'; room: AccommodationType; block: RoomBlock };

function newRate(kind: RateKind): Rate {
  if (kind === 'day') return { kind, start: 480, end: 1020, price: 0 };
  if (kind === 'overnight') return { ...overnight, price: 0 };
  return { kind, hours: kind === 'fixed' ? 6 : 1, price: 0 };
}

export function RoomDialog({ editor, close, onAdded }: { editor: Editor; close(): void; onAdded(): void }) {
  const { workspace, save: send, showSaveNotice } = useReservationPreview();
  const [saveChange] = useState(() => send);
  const { rooms, startDate: today, reservations } = useStore(workspace);
  const [selected, setSelected] = useState(rooms[0]?.id ?? '');
  const [category, setCategory] = useState('room');
  const [kind, setKind] = useState('maintenance');
  const [arrival, setArrival] = useState(today);
  const [departure, setDeparture] = useState(addDays(today, 1));
  const room = editor.kind === 'block' ? rooms.find(({ id }) => id === selected)! : editor.room;
  const [plans, setPlans] = useState(() => room && editor.kind === 'room' ? ratesFor(room) : [newRate('overnight')]);
  const policy = useStore(workspace, state => state.policy ?? defaultPolicy);
  const [advanced, setAdvanced] = useState(false);
  const [customHours, setCustomHours] = useState(() => !!room && hasCustomHours(room));
  const [customCleaning, setCustomCleaning] = useState(() => !!room && hasCustomCleaning(room));
  const nightPlan = plans.find(rate => rate.kind === 'overnight');
  const hasNight = nightPlan?.kind === 'overnight';
  const kinds = Object.keys(rateLabels) as RateKind[];
  const unused = kinds.filter(kind => !plans.some(plan => plan.kind === kind));
  const validDates = readDate(arrival) && readDate(departure) && arrival >= today && departure > arrival;
  const available = validDates && room ? availableUnits(room, { arrival, departure }, reservations, undefined, true) : 0;
  const title = editor.kind === 'release' ? (editor.block.arrival > today ? 'Cancel block' : 'Reopen rooms')
    : editor.kind === 'block' ? 'Block rooms' : room ? 'Edit accommodation' : 'Add accommodation';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    let change: Parameters<typeof saveChange>[0];
    let notice: string;
    if (editor.kind === 'room') {
      const rates: Rate[] = plans.map(({ kind }) => {
        const price = parseDepositAmount(text(kind + 'Price')) ?? 0;
        if (kind === 'overnight' && !customHours) return { kind, price, start: policy.start, end: policy.end };
        return kind === 'day' || kind === 'overnight'
          ? { kind, price, start: readTime(text(kind + 'Start')), end: readTime(text(kind + 'End')) }
          : { kind, price, hours: Number(text(kind + 'Hours')) };
      });
      const updated = {
        ...room, id: room?.id ?? category + '-' + crypto.randomUUID(),
        name: room && text('name') === compactAccommodationName(room.name) ? room.name : text('name'), capacity: Number(text('capacity')), occupancy: Number(text('occupancy')),
        rates, customHours: hasNight && customHours, customCleaning,
        minimumNights: hasNight ? Number(text('minimumNights')) : 1,
        cleaning: !customCleaning ? policy.cleaning : text('cleaning') ? Number(text('cleaning')) : NaN,
        nightlyPrice: rates.find(rate => rate.kind === 'overnight')?.price ?? 0,
      };
      if (!Number.isInteger(updated.minimumNights) || updated.minimumNights < 1 || updated.minimumNights > 365) {
        setAdvanced(true);
        toast.danger('Choose a minimum stay of 1 to 365 nights.');
        return;
      }
      const error = validateRoom(updated, rooms, reservations, today);
      if (error) { setAdvanced(true); toast.danger(error); return; }
      change = { kind: 'room', id: room?.id, category: category === 'villa' || category === 'cottage' ? category : 'room',
        customHours: updated.customHours, customCleaning, minimumNights: updated.minimumNights,
        name: updated.name, capacity: updated.capacity, occupancy: updated.occupancy, rates, cleaning: updated.cleaning, nightlyPrice: updated.nightlyPrice };
      notice = room ? 'Accommodation updated' : 'Accommodation added';
    } else if (editor.kind === 'block' && room) {
      if (!validDates) { toast.danger('Choose a start date today or later and a later reopening date.'); return; }
      const units = Number(text('units'));
      if (!Number.isInteger(units) || units < 1 || units > available) {
        toast.danger(available ? `Choose between 1 and ${available} units.` : 'No units are free for the entire period.');
        return;
      }
      if (!text('reason')) { toast.danger('Enter a reason for the block.'); return; }
      change = { kind: 'block', id: room.id, block: { arrival, departure, units,
        kind: kind === 'out' ? 'out' : 'maintenance', reason: text('reason') } };
      notice = 'Room block saved';
    } else if (editor.kind === 'release') {
      change = { kind: 'release', id: editor.room.id, blockId: editor.block.id };
      notice = editor.block.arrival > today ? 'Room block cancelled' : 'Rooms reopened';
    } else return;
    const error = await saveChange(change);
    if (error) { toast.danger(error); return; }
    if (!room) onAdded();
    close();
    showSaveNotice(notice);
  }

  return <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) close(); }}>
    <Modal.Container scroll="inside" size={editor.kind === 'room' ? 'lg' : 'md'}>
      <Modal.Dialog className={editor.kind === 'room' ? `${dialog.dialog} ${styles.editor}` : dialog.dialog}>
        <Form className={dialog.form} onSubmit={save} validationBehavior="aria">
          <Modal.Header className={dialog.header}><Modal.Heading>{title}</Modal.Heading></Modal.Header>
          <Modal.Body className={dialog.fields}>
            {editor.kind === 'room' ? <>
              <h3 className={styles.sectionHeading}>Accommodation details</h3>
              <div className={styles.pair}>
                <TextField name="name" defaultValue={room ? compactAccommodationName(room.name) : undefined} maxLength={60} isRequired>
                  <Label>Name</Label><Input placeholder="Garden suite" />
                </TextField>
                {!room && <div className={styles.choice}><Choice label="Category" options={{ room: 'Room', villa: 'Villa', cottage: 'Cottage' }} value={category} set={setCategory} /></div>}
              </div>
              <div className={styles.pair}>
                <TextField name="capacity" defaultValue={String(room?.capacity ?? 1)} inputMode="numeric" isRequired>
                  <Label>Number of units</Label><Input />
                </TextField>
                <TextField name="occupancy" defaultValue={String(room?.occupancy ?? 2)} inputMode="numeric" isRequired>
                  <Label>Max guests per unit</Label><Input />
                </TextField>
              </div>
              <h3 className={styles.sectionHeading}>Pricing</h3>
              {plans.map(plan => {
                const { kind } = plan;
                return <fieldset key={kind} className={kind === 'overnight' ? styles.baseRate : styles.rateGroup}>
                  <legend className="sr-only">{rateLabels[kind]} rate</legend>
                  <div className={styles.pair}>
                    <div className={styles.choice}>
                      <Choice label="Rate type" value={kind}
                        options={Object.fromEntries(kinds.filter(item => item === kind || unused.includes(item)).map(item => [item, rateLabels[item]]))}
                        set={value => {
                          if (value === kind) return;
                          const next = value as RateKind;
                          const original = room && ratesFor(room).find(rate => rate.kind === next);
                          setPlans(plans.map(item => item.kind === kind ? original ?? newRate(next) : item));
                        }} />
                    </div>
                    <TextField name={kind + 'Price'} defaultValue={plan.price ? (plan.price / 100).toFixed(2) : ''} inputMode="decimal" isRequired>
                      <Label>{kind === 'overnight' ? 'Price per night' : kind === 'hourly' ? 'Price per hour' : 'Price per visit'} (PHP)</Label>
                      <Input placeholder="0.00" />
                    </TextField>
                  </div>
                  {plan.kind === 'day' && <div className={styles.pair}>
                    <StayTimeField label="Starts" name="dayStart" initial={clockTime(plan.start)} />
                    <StayTimeField label="Ends" name="dayEnd" initial={clockTime(plan.end)} />
                  </div>}
                  {'hours' in plan && <TextField name={kind + 'Hours'} defaultValue={String(plan.hours)} inputMode="numeric" isRequired>
                    <Label>{kind === 'hourly' ? 'Minimum hours' : 'Duration in hours'}</Label><Input />
                  </TextField>}
                  {plans.length > 1 && <Button type="button" size="sm" variant="outline" aria-label={'Remove ' + rateLabels[kind]}
                    onPress={() => setPlans(plans.filter(item => item.kind !== kind))}>Remove rate</Button>}
                </fieldset>;
              })}
              {!!unused.length && <Dropdown>
                <Button type="button" size="sm" variant="outline">+ Add another rate</Button>
                <Dropdown.Popover placement="bottom start">
                  <Dropdown.Menu aria-label="Additional rates">
                    {unused.map(kind => <Dropdown.Item key={kind} id={kind}
                      onAction={() => setPlans([...plans, newRate(kind)])}>{rateLabels[kind]}</Dropdown.Item>)}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>}
              <p className={styles.hint}>Rates share the same units. Existing bookings keep their prices.</p>
              <Button type="button" variant="outline" aria-expanded={advanced} aria-controls="rate-options"
                onPress={() => setAdvanced(!advanced)}>Advanced settings {advanced ? '−' : '+'}</Button>
              <div className={styles.advanced} id="rate-options" hidden={!advanced}>
                {hasNight && <>
                  <Switch isSelected={customHours} onChange={setCustomHours}>
                    <Switch.Control><Switch.Thumb /></Switch.Control><Switch.Content>Custom overnight times</Switch.Content>
                  </Switch>
                  {customHours && <div className={styles.pair}>
                    <StayTimeField label="Check-in" name="overnightStart" initial={clockTime(room && hasCustomHours(room) ? nightPlan.start : policy.start)} />
                    <StayTimeField label="Check-out" name="overnightEnd" initial={clockTime(room && hasCustomHours(room) ? nightPlan.end : policy.end)} />
                  </div>}
                  <TextField name="minimumNights" defaultValue={String(room?.minimumNights ?? 1)} inputMode="numeric" isRequired>
                    <Label>Minimum nights</Label><Input />
                  </TextField>
                </>}
                <Switch isSelected={customCleaning} onChange={setCustomCleaning}>
                  <Switch.Control><Switch.Thumb /></Switch.Control><Switch.Content>Custom cleaning time</Switch.Content>
                </Switch>
                {customCleaning && <TextField name="cleaning" defaultValue={String(room?.cleaning ?? policy.cleaning)} inputMode="numeric" isRequired>
                  <Label>Cleaning time after each stay (minutes)</Label><Input />
                </TextField>}
              </div>
              <p className={styles.hint}>{hasNight && (customHours ? 'Custom overnight times' :
                formatArrivalTime(policy.start) + ' check-in · ' + formatArrivalTime(policy.end) + ' checkout')}
                {hasNight && ' · '}{customCleaning ? 'Custom cleaning time' : policy.cleaning + ' min cleaning'}</p>
            </> : editor.kind === 'block' ? <>
              <Choice label="Room type" options={Object.fromEntries(rooms.map((item) => [item.id, compactAccommodationName(item.name)]))}
                value={selected} set={setSelected} />
              <Choice label="Status" options={{ maintenance: 'Under maintenance', out: 'Out of service' }} value={kind} set={setKind} />
              <div className={styles.pair}>
                <label>From<Input type="date" min={today} value={arrival} onChange={(e) => setArrival(e.target.value)} /></label>
                <label>Reopens<Input type="date" min={readDate(arrival) ? addDays(arrival, 1) : today} value={departure} onChange={(e) => setDeparture(e.target.value)} /></label>
              </div>
              <TextField name="units" defaultValue="1" inputMode="numeric" isRequired><Label>Units to block</Label><Input /></TextField>
              <p aria-live="polite" className={styles.hint}>{validDates ? `${available} available throughout the selected dates.` : 'Choose a later reopening date.'}</p>
              <TextField name="reason" maxLength={100} isRequired><Label>Reason</Label><Input placeholder="Air conditioning repair" /></TextField>
            </> : <p>Release {editor.block.units} {editor.block.units === 1 ? 'unit' : 'units'} of {compactAccommodationName(editor.room.name)} for booking
              from {formatDate(editor.block.arrival < today ? today : editor.block.arrival)} until {formatDate(editor.block.departure)}?</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button type="button" variant="outline" onPress={close}>{editor.kind === 'release' ? 'Keep block' : 'Cancel'}</Button>
            <Button type="submit">{editor.kind === 'room' && room ? 'Save changes' : title}</Button>
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
