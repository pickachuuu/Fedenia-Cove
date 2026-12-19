'use client';

import { Button } from '@heroui/react/button';
import { Switch } from '@heroui/react/switch';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { EmailPreview } from '../../../features/guests/email-preview';
import { sampleEmail, scheduleKinds, templateKinds, templates, type TemplateKind } from '../../../../../../supabase/functions/_shared/demo/email-templates';
import { Confirmation, DetailDialog } from '../../../components/dialogs/dialog';
import { Choice } from '../../../features/reservations/choice';
import { formatStayEvent } from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { emailCommand, type EmailSettings } from './email-actions';
import { useMobile } from '../use-mobile';
import page from '../staff-page.module.css';
import styles from './settings.module.css';
import history from '../../../features/guests/communication-history.module.css';

const options = Object.fromEntries(templateKinds.map(kind => [kind, templates[kind][0]]));
const status: Record<string, string> = {
  pending: 'Waiting for Resend', accepted: 'Accepted by Resend', unknown: 'Acceptance unverified',
  delivered: 'Delivered', bounced: 'Bounced', failed: 'Failed', delayed: 'Delayed', suppressed: 'Suppressed',
};

export function EmailTemplates() {
  const { workspace, previewId, showSaveNotice, dismissSaveNotice } = useReservationPreview();
  const mobile = useMobile();
  const mailbox = useStore(workspace, state => state.testRecipient);
  const rooms = useStore(workspace, state => state.rooms);
  const day = useStore(workspace, state => state.startDate);
  const [kind, setKind] = useState<TemplateKind>('confirmation');
  const [settings, setSettings] = useState<EmailSettings>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState('');
  const [revision, refresh] = useState(0);
  const scheduled = scheduleKinds.find(item => item === kind);
  const last = settings?.tests[kind];
  const canSend = !previewId && mailbox;

  useEffect(() => {
    if (previewId || busy) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      const result = await emailCommand({ action: 'settings' });
      if (cancelled) return;
      if ('paused' in result) {
        setSettings(result);
        if (Object.values(result.tests).some(test => test && ['accepted','pending','delayed'].includes(test.status))) {
          timer = setTimeout(load, 30000);
        }
      } else if ('error' in result) setError(result.error);
    }
    void load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [previewId, revision, busy]);

  async function toggle(enabled: boolean) {
    if (!scheduled || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await emailCommand({ action: 'toggle', kind: scheduled, enabled });
      if ('error' in result) setError(result.error);
      if ('paused' in result) {
        setSettings(result);
        if (!mobile) showSaveNotice(enabled ? 'Scheduled email enabled' : 'Scheduled email paused');
      }
    } finally { setBusy(false); }
  }

  async function send() {
    const result = await emailCommand({ action: 'test', kind, id, day });
    refresh(n => n + 1);
    if ('error' in result) return result.error;
    if (!('accepted' in result)) return 'Check the latest test before retrying.';
    setId('');
    showSaveNotice('Resend accepted the test email.');
  }

  const close = () => setId('');
  const sample = id && sampleEmail(kind, day, id, rooms);
  const preview = sample && <div className={history.message}>
    <EmailPreview title="Sample guest email" message={sample} />
  </div>;
  return <section className={page.tile + ' ' + styles.policy} aria-labelledby="template-heading">
    <div>
      <h2 id="template-heading">Email templates</h2>
      <p className={styles.hint}>{canSend ? 'All guest email tests go to ' + mailbox + '.' : 'Preview only. No email will be sent.'}</p>
    </div>
    <Choice label="Guest email" options={options} value={kind} set={key => setKind(key as TemplateKind)} />
    <div>
      <p className="text-sm">{templates[kind][1]}</p>
      {scheduled && !previewId && <>
        <p className={styles.hint}>New demo bookings only · Philippine time</p>
        {settings && <Switch isSelected={!settings.paused.includes(scheduled)} isDisabled={busy || !canSend}
          onChange={toggle} aria-label={'Schedule ' + templates[kind][0]}>
          <Switch.Content className="min-h-10 text-sm"><Switch.Control><Switch.Thumb /></Switch.Control>
            <span role="status">{settings.paused.includes(scheduled) ? 'Schedule paused' : 'Schedule enabled'}</span>
          </Switch.Content>
        </Switch>}
      </>}
      {last && <p className={styles.hint} role="status">Last test · {status[last.status]} · {formatStayEvent(last.at)}</p>}
    </div>
    {error && <p role="alert">{error}</p>}
    <Button className={styles.save} variant="outline" aria-haspopup="dialog" onPress={() => { dismissSaveNotice(); setId(crypto.randomUUID()); }}>Preview email</Button>
    {sample && (canSend
      ? <Confirmation title={sample.subject} icon="reservations" subtitle={'Fictional booking · Sends only to ' + mailbox}
          action="Send test email" save={send} close={close}>{preview}</Confirmation>
      : <DetailDialog title={sample.subject} icon="reservations" subtitle="Fictional booking · Preview only" close={close}>{preview}</DetailDialog>)}
  </section>;
}
