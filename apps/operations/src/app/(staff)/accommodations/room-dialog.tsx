'use client';

import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Modal } from '@heroui/react/modal';
import { Select } from '@heroui/react/select';
import { TextField } from '@heroui/react/textfield';
import { toast } from '@heroui/react/toast';
import { useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import {
  addDays, availableUnits, compactAccommodationName, formatDate, parseDepositAmount, readDate,
  type AccommodationType, type RoomBlock,
} from '../../../features/reservations/preview-data';
import { validateRoom } from '../../../features/reservations/room-inventory';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import dialog from '../../../features/reservations/reservation-dialog.module.css';
import styles from './accommodations-layout.module.css';

export type Editor = { kind: 'room'; room?: AccommodationType } | { kind: 'block' }
  | { kind: 'release'; room: AccommodationType; block: RoomBlock };

function Choice({ label, options, value, set }: {
  label: string; options: Record<string, string>; value: string; set(value: string): void;
}) {
  return <Select fullWidth value={value} onChange={(key) => key && set(String(key))}>
    <Label>{label}</Label>
    <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
    <Select.Popover><ListBox>{Object.entries(options).map(([id, name]) =>
      <ListBox.Item key={id} id={id} textValue={name}>{name}<ListBox.ItemIndicator /></ListBox.Item>)}</ListBox></Select.Popover>
  </Select>;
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
  const validDates = readDate(arrival) && readDate(departure) && arrival >= today && departure > arrival;
  const available = validDates && room ? availableUnits(room, { arrival, departure }, reservations) : 0;
  const title = editor.kind === 'release' ? (editor.block.arrival > today ? 'Cancel block' : 'Reopen rooms')
    : editor.kind === 'block' ? 'Block rooms' : room ? 'Edit room type' : 'Add room type';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    let change: Parameters<typeof saveChange>[0];
    let notice: string;
    if (editor.kind === 'room') {
      const updated = {
        ...room, id: room?.id ?? category + '-' + crypto.randomUUID(),
        name: room && text('name') === compactAccommodationName(room.name) ? room.name : text('name'), capacity: Number(text('capacity')), occupancy: Number(text('occupancy')),
        nightlyPrice: parseDepositAmount(text('rate')) ?? 0,
      };
      const error = validateRoom(updated, rooms, reservations, today);
      if (error) { toast.danger(error); return; }
      change = { kind: 'room', id: room?.id, category: category === 'villa' || category === 'cottage' ? category : 'room',
        name: updated.name, capacity: updated.capacity, occupancy: updated.occupancy, nightlyPrice: updated.nightlyPrice };
      notice = room ? 'Room type updated' : 'Room type added';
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
    <Modal.Container scroll="inside">
      <Modal.Dialog className={dialog.dialog}>
        <Form className={dialog.form} onSubmit={save} validationBehavior="aria">
          <Modal.Header className={dialog.header}><Modal.Heading>{title}</Modal.Heading></Modal.Header>
          <Modal.Body className={dialog.fields}>
            {editor.kind === 'room' ? <>
              <TextField name="name" defaultValue={room ? compactAccommodationName(room.name) : undefined} maxLength={60} isRequired>
                <Label>Room type name</Label><Input placeholder="Garden suite" />
              </TextField>
              {!room && <Choice label="Category" options={{ room: 'Room', villa: 'Villa', cottage: 'Cottage' }} value={category} set={setCategory} />}
              <div className={styles.pair}>
                <TextField name="capacity" defaultValue={String(room?.capacity ?? 1)} inputMode="numeric" isRequired>
                  <Label>Units</Label><Input />
                </TextField>
                <TextField name="occupancy" defaultValue={String(room?.occupancy ?? 2)} inputMode="numeric" isRequired>
                  <Label>Guests per unit</Label><Input />
                </TextField>
              </div>
              <TextField name="rate" defaultValue={room ? (room.nightlyPrice / 100).toFixed(2) : ''} inputMode="decimal" isRequired>
                <Label>Nightly rate (PHP)</Label><Input placeholder="0.00" />
              </TextField>
              <p className={styles.hint}>Existing reservations keep their agreed prices.</p>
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
