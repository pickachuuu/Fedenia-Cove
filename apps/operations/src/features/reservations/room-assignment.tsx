import styles from './room-assignment.module.css';
import { useState } from 'react';
import { Button } from '@heroui/react/button';
import { useStore } from 'zustand';
import { Field, StaffDialog, useDraft } from '../../components/dialogs/dialog';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { useReservationPreview } from './reservation-preview';
import { canPerformReservationAction } from './reservation-permissions';
import { Choice } from './choice';
import { activeBooking, assignmentLabel, begins, ends, freeUnits, wholeResortLabel, type Reservation, type Unit } from './preview-data';

export function RoomAssignments({ reservation }: { reservation: Reservation }) {
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const { rooms, reservations } = useStore(workspace);
  const canEdit = canPerformReservationAction(useStaffPermissions(), 'edit') && activeBooking(reservation)
    && !reservation.checkedInAt && !reservation.checkedOutAt && !reservation.wholeResort;
  const [editing, setEditing] = useState<Unit>();
  const room = rooms.find(r => r.id === editing?.type);
  const targets = room && editing ? freeUnits(room, begins(reservation), ends(reservation) + (editing.cleaning ?? 0),
    reservations, reservation.reference).filter(u => !reservation.units.some(l => l.assignment?.unitId === u.id)) : [];
  const count = reservation.units.length;
  const heading = reservation.wholeResort ? wholeResortLabel : count === 1 ? 'Room assignment' : 'Room assignments';
  return <section className={styles.assignments} aria-label={heading}>
    <h3>{heading}{count > 1 && <span> · {count} units</span>}</h3>
    <ul>
      {reservation.units.map((line, index) => {
        const name = assignmentLabel(line, rooms);
        return <li key={line.lineId ?? index}>
          <div className={styles.identity}>
            <strong>{name ?? 'Unassigned'}</strong>
            <span>{line.name}{line.assignment?.locked && ' · Fixed'}</span>
          </div>
          {canEdit && line.assignment && line.lineId && (
            <Button size="sm" variant="outline" aria-haspopup="dialog" onPress={() => setEditing(line)}>
              Change room<span className="sr-only"> for {name}</span>
            </Button>
          )}
        </li>;
      })}
    </ul>
    {editing && <ChangeRoom name={assignmentLabel(editing, rooms)!} options={Object.fromEntries(targets.map(u => [u.id, u.name]))}
      close={() => setEditing(undefined)} submit={async (target, reason) => {
        const error = await save({ kind: 'assign', move: { reference: reservation.reference, lineId: editing.lineId!, target, reason } });
        if (!error) { setEditing(undefined); showSaveNotice('Room changed'); }
        return error;
      }} />}
  </section>;
}

function ChangeRoom({ name, options, close, submit }: {
  name: string; options: Record<string,string>; close(): void; submit(target: string, reason: string): Promise<string | undefined>;
}) {
  const { draft, form, update } = useDraft({ target: '', reason: '' });
  const [save] = useState(() => submit);
  return <StaffDialog icon="spaces" title="Change room" subtitle={name} form={form} action="Change room" close={close}
    save={async () => draft.target && draft.reason.trim() ? save(draft.target, draft.reason) : 'Choose a room and enter a reason.'}>
    {Object.keys(options).length ? <>
      <Choice label="Available for the entire stay" value={draft.target} options={options} set={target => update({ target })} />
      <Field label="Reason for change" value={draft.reason} set={reason => update({ reason })} />
      <p>This fixes the assignment. Rates and payments stay the same.</p>
    </> : <p>No other unit of this type is free for the entire stay.</p>}
  </StaffDialog>;
}
