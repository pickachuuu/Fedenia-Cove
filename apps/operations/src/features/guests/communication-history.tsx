'use client';

import Image from 'next/image';
import emblem from '../../../../website/public/brand/working-logo/emblem.svg';
import { Button } from '@heroui/react/button';
import { Confirmation, DetailDialog } from '../../components/dialogs/dialog';
import { useState } from 'react';
import { useStore } from 'zustand';
import {
  confirmationContent, confirmationError, type Communication,
} from '../../../../../supabase/functions/_shared/demo/communications';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { formatStayEvent } from '../reservations/preview-data';
import { useReservationPreview } from '../reservations/reservation-preview';
import styles from './communication-history.module.css';

type Preview = Pick<Communication, 'recipient' | 'subject' | 'body'> & {
  action?: { label: string; submit(): Promise<string | undefined> };
};

export function useConfirmations({ guestId, reference }: { guestId?: string; reference?: string }) {
  const permissions = useStaffPermissions();
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const messages = useStore(workspace, state => state.communications);
  const reservation = useStore(workspace, state => state.reservations.find(item => item.reference === reference));
  const [preview, setPreview] = useState<Preview>();

  const visible = (reference || (guestId && permissions.includes('guests.view'))) &&
    permissions.includes('reservations.view') && permissions.includes('communications.view');

  const history = messages.filter(item => (!reference || item.reference === reference) && (!guestId || item.guestId === guestId))
    .sort((a, b) => b.at.localeCompare(a.at));
  const canSend = visible && reservation && permissions.includes('communications.send')
    && reservation.status === 'confirmed' && !reservation.checkedOutAt;
  const reason = reservation && confirmationError(reservation);
  const resend = history.some(item => item.status === 'simulated');

  function prepare() {
    if (!reference || !reservation) return;
    // Keep the save callback bound to the same revision and recipient shown in the preview.
    const id = crypto.randomUUID();
    let content;
    try {
      content = confirmationContent(reservation);
    } catch {
      setPreview({ subject: 'Preview unavailable', body: 'Check the reservation details before retrying.', recipient: reservation.guest.email });
      return;
    }
    setPreview({
      ...content,
      action: {
        label: resend ? 'Simulate resend' : 'Simulate confirmation',
        submit: () => save({ kind: 'confirmation', reference, id }),
      },
    });
  }

  function close() {
    setPreview(undefined);
  }

  async function submit() {
    if (!preview?.action || !canSend) return 'This reservation is no longer eligible.';
    const problem = await preview.action.submit();
    if (problem) return problem;
    close();
    showSaveNotice('Confirmation simulated. No email was sent.');
  }

  const message = preview && (
    <div className={styles.message}>
      <p>To: {preview.recipient || 'No email address'}</p>
      <div className={styles.brand}><Image src={emblem} alt="" width={32} height={32} />Fedenia Cove</div>
      <p>{preview.body}</p>
    </div>
  );

  const dialog = preview?.action ? (
        <Confirmation icon="reservations" title={preview.subject} subtitle="Simulation only. No email will be sent."
          close={close} action={preview.action.label} save={submit}>{message}</Confirmation>
      ) : preview ? (
        <DetailDialog icon="reservations" title={preview.subject} subtitle="Simulation only. No email was sent."
          close={close}>{message}</DetailDialog>
      ) : null;
  return { visible, history, canSend, reason, resend, prepare, setPreview, dialog };
}

export function CommunicationHistory(props: { guestId?: string; reference?: string }) {
  const { visible, history, canSend, reason, resend, prepare, setPreview, dialog } = useConfirmations(props);
  if (!visible) return null;
  return (
    <section className={styles.history} aria-label="Confirmation history">
      {canSend ? reason ? <p className="text-muted">{reason}</p> : (
        <Button size="sm" variant="outline" aria-haspopup="dialog" onPress={prepare}>
          {resend ? 'Preview resend' : 'Preview confirmation'}
        </Button>
      ) : null}
      {!history.length ? <p className="text-muted">No confirmation history yet.</p> : (
        <ul>
          {history.map(item => (
            <li key={item.id}>
              <div>
                <p className="font-medium">{item.reference} · {item.status === 'simulated' ? 'Simulated' : item.status === 'failed' ? 'Failed' : 'Skipped'}</p>
                <p>{item.status === 'skipped' ? 'No valid reservation email' : item.recipient}</p>
                <p className="text-xs text-muted">{item.origin === 'automatic' ? 'Automatic' : item.actor} · {formatStayEvent(item.at)}</p>
              </div>
              <Button size="sm" variant="outline" aria-haspopup="dialog" aria-label={`View confirmation for ${item.reference}, ${formatStayEvent(item.at)}`} onPress={() => setPreview(item)}>View</Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </section>
  );
}
