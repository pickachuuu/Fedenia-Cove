'use client';

import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Label } from '@heroui/react/label';
import { TextArea } from '@heroui/react/textarea';
import { TextField } from '@heroui/react/textfield';
import { useStore } from 'zustand';
import { ActivityList } from '../../app/(staff)/reservations/reservation-activity';
import { useDraft } from '../../components/dialogs/dialog';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { useReservationPreview } from '../reservations/reservation-preview';
import styles from './guest-notes.module.css';

type Target = { guestId: string } | { reference: string };

function NoteForm({ target }: { target: Target }) {
  const { save, showSaveNotice } = useReservationPreview();
  const { draft, update, form } = useDraft({ body: '' });
  const body = draft.body.trim();

  async function submit() {
    if (!body) return 'Enter a note.';
    const error = await save({ kind: 'note', target, body });
    if (error) return error;
    update({ body: '' });
    showSaveNotice('Note added');
  }

  return (
    <Form className={styles.form} onSubmit={event => { event.preventDefault(); void form.submit(submit); }}>
      <TextField isRequired isDisabled={form.pending} value={draft.body} onChange={value => update({ body: value })}>
        <Label>{'guestId' in target ? 'Guest note' : 'Reservation note'}</Label>
        <TextArea rows={3} maxLength={2000} fullWidth placeholder="Add an internal note" />
      </TextField>
      {form.error && <p role="alert" className="text-sm text-danger">{form.error}</p>}
      <div className={styles.actions}>
        <span className="text-xs text-muted">Staff only · {draft.body.length}/2000</span>
        <Button size="sm" type="submit" isDisabled={!body} isPending={form.pending}>Add note</Button>
      </div>
    </Form>
  );
}

export function GuestNotes({ guestId, reference, compact }: { guestId?: string; reference?: string; compact?: boolean }) {
  const permissions = useStaffPermissions();
  const { workspace } = useReservationPreview();
  const notes = useStore(workspace, state => state.notes);
  if (!!guestId === !!reference) return null;
  const scope = guestId ? 'guests' : 'reservations';
  if (!permissions.includes(`${scope}.view`) || !permissions.includes(`${scope}.notes.view`)) return null;
  const target: Target = guestId ? { guestId } : { reference: reference! };
  const history = notes
    .filter(note => guestId ? note.guestId === guestId : note.reference === reference)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, compact ? 2 : undefined)
    .map(({ actor, at, id, body }) => ({ actor, at, key: id, message: body }));

  return (
    <section className={styles.notes} aria-label={guestId ? 'Guest notes' : 'Reservation notes'}>
      {!compact && permissions.includes(`${scope}.notes.manage`) && <NoteForm key={scope + (guestId ?? reference)} target={target} />}
      {history.length ? <ActivityList history={history} /> : <p className="text-sm text-muted">No notes yet.</p>}
    </section>
  );
}
