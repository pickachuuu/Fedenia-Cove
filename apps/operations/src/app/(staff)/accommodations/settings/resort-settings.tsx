'use client';

import { Button, buttonVariants } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { clockTime, defaultPolicy, readTime, validMinute } from '../../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../../features/reservations/reservation-preview';
import { StayTimeField } from '../../../../features/reservations/stay-time-field';
import page from '../../staff-page.module.css';
import styles from '../accommodations-layout.module.css';

export function ResortSettings() {
  const { enabled, pending, workspace, save, showSaveNotice, previewId } = useReservationPreview();
  const policy = useStore(workspace, state => state.policy ?? defaultPolicy);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const start = readTime(String(data.get('start')));
    const end = readTime(String(data.get('end')));
    const cleaning = Number(data.get('cleaning'));
    if (!validMinute(start) || !validMinute(end)) return setError('Enter both times.');
    if (!data.get('cleaning') || !Number.isInteger(cleaning) || cleaning < 0 || cleaning > 1440) {
      return setError('Enter 0 to 1,440 whole minutes for cleaning.');
    }
    setSaving(true);
    const problem = await save({ kind: 'policy', policy: { start, end, cleaning } });
    setSaving(false);
    setError(problem ?? '');
    if (!problem) showSaveNotice('Resort settings saved');
  }

  if (pending) return <div className={page.tile} aria-busy="true" />;
  if (!enabled) return <p>Resort settings are unavailable.</p>;
  return <Form key={JSON.stringify(policy)} className={page.tile + ' ' + styles.policy} onSubmit={submit}>
    <div>
      <h2>Booking defaults</h2>
      <p className={styles.hint}>{previewId ? 'Temporary settings will be discarded when you switch back.' : 'Changes apply to new bookings across the resort.'}</p>
    </div>
    <div className={styles.pair}>
      <StayTimeField label="Overnight check-in" name="start" initial={clockTime(policy.start)} />
      <StayTimeField label="Checkout" name="end" initial={clockTime(policy.end)} />
    </div>
    <TextField name="cleaning" defaultValue={String(policy.cleaning)} inputMode="numeric" isRequired>
      <Label>Cleaning time after each stay (minutes)</Label><Input />
      <p className={styles.hint}>The unit stays unavailable for this long after checkout. Enter 0 for no buffer.</p>
    </TextField>
    <p className={styles.hint}>Existing bookings and custom accommodation settings stay unchanged. All times are local to the resort.</p>
    {error && <p role="alert">{error}</p>}
    <div className={styles.line}>
      <Link href="/accommodations" className={buttonVariants({ variant: 'outline' })}>Back to rooms</Link>
      <Button type="submit" isDisabled={saving}>Save settings</Button>
    </div>
  </Form>;
}
