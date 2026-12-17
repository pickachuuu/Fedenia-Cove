'use client';

import { bookingEmailHtml } from '../../../../../supabase/functions/_shared/demo/booking-email';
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

const labels: Record<Communication['status'], string> = {
  simulated: 'Simulated', skipped: 'Skipped', pending: 'Waiting for Resend',
  accepted: 'Accepted by Resend', failed: 'Failed', unknown: 'Acceptance unverified',
};

const deliveryLabels: Record<NonNullable<Communication['delivery']>, string> = {
  delayed: 'Delivery delayed', delivered: 'Delivered', bounced: 'Bounced',
  failed: 'Delivery failed', suppressed: 'Suppressed by Resend',
};

type Preview = Pick<Communication, 'recipient' | 'subject' | 'body' | 'kind' | 'testRecipient'> & {
  action?: { label: string; submit(): Promise<string | undefined> };
};

export function useConfirmations({ guestId, reference }: { guestId?: string; reference?: string }) {
  const permissions = useStaffPermissions();
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const testRecipient = useStore(workspace, state => state.testRecipient);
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
  const resend = history.some(item => (item.kind ?? 'confirmation') === 'confirmation' && (item.status === 'simulated' || item.status === 'accepted'));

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
      ...content, testRecipient,
      action: {
        label: testRecipient ? 'Send test email' : resend ? 'Simulate resend' : 'Simulate confirmation',
        async submit() {
          const problem = await save({ kind: 'confirmation', reference, id });
          if (problem) return problem;
          const saved = workspace.getState().communications.find(item => item.id === id);
          if (!saved) return 'Check communication history before retrying.';
          if (saved.status === 'failed' || saved.status === 'unknown') {
            return saved.reason ?? 'Test failed. Check communication history.';
          }
          showSaveNotice(saved.status === 'accepted' ? 'Resend accepted the test email.' :
            saved.status === 'pending' ? 'Test recorded. Check history for the result.' : 'Confirmation simulated. No email was sent.');
        },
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
  }

  const message = preview && (
    <div className={styles.message}>
      <p>Booking contact: {preview.recipient || 'No email address'}</p>
      <iframe title="Booking email preview" sandbox="" srcDoc={bookingEmailHtml(preview, 'preview')} />
    </div>
  );

  const dialog = preview?.action ? (
        <Confirmation icon="reservations" title={preview.subject} subtitle={preview.testRecipient ? `Test only. Sends to ${preview.testRecipient}, never to the guest.` : 'Simulation only. No email will be sent.'}
          close={close} action={preview.action.label} save={submit}>{message}</Confirmation>
      ) : preview ? (
        <DetailDialog icon="reservations" title={preview.subject} subtitle={preview.testRecipient ? `Test destination: ${preview.testRecipient}` : 'Simulation only. No email was sent.'}
          close={close}>{message}</DetailDialog>
      ) : null;
  return { visible, history, canSend, reason, resend, prepare, setPreview, dialog };
}

export function CommunicationHistory(props: { guestId?: string; reference?: string }) {
  const { visible, history, canSend, reason, resend, prepare, setPreview, dialog } = useConfirmations(props);
  if (!visible) return null;
  return (
    <section className={styles.history} aria-label="Communication history">
      {canSend ? reason ? <p className="text-muted">{reason}</p> : (
        <Button size="sm" variant="outline" aria-haspopup="dialog" onPress={prepare}>
          {resend ? 'Preview resend' : 'Preview confirmation'}
        </Button>
      ) : null}
      {!history.length ? <p className="text-muted">No emails yet.</p> : (
        <ul>
          {history.map(item => (
            <li key={item.id}>
              <div>
                <p className="font-medium">{item.subject} · {item.delivery ? deliveryLabels[item.delivery] : labels[item.status]}</p>
                <p>{item.status === 'skipped' ? 'No valid reservation email' : item.testRecipient || item.recipient}</p>
                {item.deliveryAt && <p className="text-xs text-muted">Delivery status updated {formatStayEvent(item.deliveryAt)}</p>}
                {item.reason && <p className="text-xs text-muted">{item.reason}</p>}
                <p className="text-xs text-muted">{item.origin === 'automatic' ? 'Automatic' : item.actor} · {formatStayEvent(item.at)}</p>
              </div>
              <Button size="sm" variant="outline" aria-haspopup="dialog" aria-label={`View ${item.subject}, ${formatStayEvent(item.at)}`} onPress={() => setPreview(item)}>View</Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </section>
  );
}
