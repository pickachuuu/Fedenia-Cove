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
import { useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import {
  categoriesFor, categoryId, type Category, defaultPolicy, formatArrivalTime, hasCustomCleaning, hasCustomHours, rateLabels, ratesFor, overnight, type Rate, type RateKind, clockTime, readTime, addDays, availableUnits, compactAccommodationName, formatDate, parseDepositAmount, readDate,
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

type NewCategory = Pick<Category, 'name' | 'facility'>;

function CategoryEditor({ categories, initial, onUse, onCancel }: {
  categories: Category[];
  initial: NewCategory;
  onUse(category: NewCategory): void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [facility, setFacility] = useState(initial.facility);
  const [error, setError] = useState('');
  function useCategory() {
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) return setError('Enter a category name.');
    const existing = categories.find(item => item.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) return setError(existing.archived
      ? 'This category is archived. Restore it in Resort settings.'
      : 'This category already exists. Choose it from the list.');
    onUse({ name: trimmed, facility });
  }

  return <section className={styles.rateGroup} aria-label="New category">
    <div className={styles.pair}>
      <TextField value={name} maxLength={48} isRequired isInvalid={!!error}
        onChange={value => { setName(value); setError(''); }}>
        <Label>Category name</Label>
        <Input autoFocus placeholder={facility ? 'Event pavilion' : 'Suite'} onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            useCategory();
          }
        }} />
      </TextField>
      <div className={styles.choice}>
        <Choice label="Booking type" options={{ stay: 'Accommodation', venue: 'Facility' }}
          value={facility ? 'venue' : 'stay'} set={value => setFacility(value === 'venue')} />
      </div>
    </div>
    {error && <p role="alert" className={styles.categoryError}>{error}</p>}
    <p className={styles.hint}>{facility ? 'For halls and venues rented by time or by day.' : 'For rooms and other spaces that can offer overnight stays.'}</p>
    <div className={styles.categoryActions}>
      {onCancel && <Button type="button" size="sm" variant="outline" onPress={onCancel}>Back to categories</Button>}
      <Button type="button" size="sm" onPress={useCategory}>Use category</Button>
    </div>
  </section>;
}

export function RoomDialog({ editor, close, onAdded }: { editor: Editor; close(): void; onAdded(): void }) {
  const { workspace, save: send, showSaveNotice } = useReservationPreview();
  const [saveChange] = useState(() => send);
  const { rooms, startDate: today, reservations } = useStore(workspace);
  const [selected, setSelected] = useState(rooms[0]?.id ?? '');
  const [kind, setKind] = useState('maintenance');
  const [arrival, setArrival] = useState(today);
  const [departure, setDeparture] = useState(addDays(today, 1));
  const room = editor.kind === 'block' ? rooms.find(({ id }) => id === selected)! : editor.room;
  const [plans, setPlans] = useState(() => room && editor.kind === 'room' ? ratesFor(room) : [newRate('overnight')]);
  const policy = useStore(workspace, state => state.policy ?? defaultPolicy);
  const categories = categoriesFor(policy).filter(item => !item.archived);
  const [category, setCategory] = useState(room ? categoryId(room) : categories[0]?.id ?? 'new');
  const [newCategory, setNewCategory] = useState<NewCategory>();
  const [editingCategory, setEditingCategory] = useState(editor.kind === 'room' && !categories.length);
  const categoryButton = useRef<HTMLButtonElement>(null);
  const facility = !!(category === 'new' ? newCategory : categories.find(item => item.id === category))?.facility;
  function finishCategory() {
    setEditingCategory(false);
    requestAnimationFrame(() => categoryButton.current?.focus());
  }
  function chooseCategory(id: string, draft = newCategory) {
    setCategory(id);
    if (id === 'new' ? draft?.facility : categories.find(item => item.id === id)?.facility) {
      const timed = plans.filter(plan => plan.kind !== 'overnight');
      setPlans(timed.length ? timed : [newRate('day')]);
    }
  }
  const [advanced, setAdvanced] = useState(false);
  const [customHours, setCustomHours] = useState(() => !!room && hasCustomHours(room));
  const [customCleaning, setCustomCleaning] = useState(() => !!room && hasCustomCleaning(room));
  const nightPlan = plans.find(rate => rate.kind === 'overnight');
  const hasNight = nightPlan?.kind === 'overnight';
  const kinds = Object.keys(rateLabels).filter(kind => !facility || kind !== 'overnight') as RateKind[];
  const unused = kinds.filter(kind => !plans.some(plan => plan.kind === kind));
  const validDates = readDate(arrival) && readDate(departure) && arrival >= today && departure > arrival;
  const available = validDates && room ? availableUnits(room, { arrival, departure }, reservations, undefined, true) : 0;
  const title = editor.kind === 'release' ? (editor.block.arrival > today ? 'Cancel block' : 'Reopen rooms')
    : editor.kind === 'block' ? 'Block units' : room ? 'Edit space' : 'Add space';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingCategory) return;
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
        ...room, facility, category, id: room?.id ?? crypto.randomUUID(),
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
      change = { kind: 'room', id: room?.id, category,
        newCategory: category === 'new' ? newCategory : undefined,
        customHours: updated.customHours, customCleaning, minimumNights: updated.minimumNights,
        name: updated.name, capacity: updated.capacity, occupancy: updated.occupancy, rates, cleaning: updated.cleaning, nightlyPrice: updated.nightlyPrice };
      notice = room ? 'Changes saved' : 'Space added';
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
              <h3 className={styles.sectionHeading}>Details</h3>
              <TextField name="name" defaultValue={room ? compactAccommodationName(room.name) : undefined} maxLength={60} isRequired>
                <Label>Name</Label><Input placeholder="Garden suite" />
              </TextField>
              {editingCategory ? <CategoryEditor categories={categoriesFor(policy)}
                initial={newCategory ?? { name: '', facility }}
                onCancel={categories.length || newCategory ? finishCategory : undefined}
                onUse={draft => {
                  setNewCategory(draft);
                  chooseCategory('new', draft);
                  finishCategory();
                }} /> : <>
                <div className={styles.categoryRow}>
                  <Choice label="Category"
                    options={{ ...Object.fromEntries(categories.map(item => [item.id, item.name])),
                      ...(newCategory ? { new: newCategory.name } : {}) }}
                    value={category} set={chooseCategory} />
                  <Button ref={categoryButton} type="button" onPress={() => setEditingCategory(true)}>
                    {newCategory ? 'Edit new category' : 'New category'}
                  </Button>
                </div>
                {category === 'new' && <p className={styles.hint} role="status">This category will be created when you save the space.</p>}
              </>}
              {facility && <p className={styles.hint}>Facilities use timed rates. Their guests don’t count toward sleeping capacity.</p>}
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
              <Choice label="Room or facility" options={Object.fromEntries(rooms.map((item) => [item.id, compactAccommodationName(item.name)]))}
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
            <Button type="submit" isDisabled={editingCategory}>{editor.kind === 'room' && room ? 'Save changes' : title}</Button>
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
