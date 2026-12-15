'use client';

import { CategorySettings } from './category-settings';
import { Button, buttonVariants } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { clockTime, defaultPolicy, parseDepositAmount, readTime, validMinute } from '../../../../features/reservations/preview-data';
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
    const amount = (key: string) => parseDepositAmount(String(data.get(key)));
    const nightly = amount('nightly');
    const price = amount('dayPrice');
    if ((data.get('nightly') && !nightly) || (data.get('dayPrice') && !price)) return setError('Enter positive package prices or leave them blank.');
    const day = price ? { price, guests: Number(data.get('guests')), start: readTime(String(data.get('dayStart'))), end: readTime(String(data.get('dayEnd'))) } : undefined;
    if (day && (!Number.isSafeInteger(day.guests) || day.guests < 1 || !validMinute(day.start) || !validMinute(day.end) || day.end <= day.start)) {
      return setError('Enter the day guest limit and a time range ending later the same day.');
    }
    setSaving(true);
    const problem = await save({ kind: 'policy', policy: { start, end, cleaning, exclusive: { nightly, day } } });
    setSaving(false);
    setError(problem ?? '');
    if (!problem) showSaveNotice('Resort settings saved');
  }

  if (pending) return <div className={page.tile} aria-busy="true" />;
  if (!enabled) return <p>Resort settings are unavailable.</p>;
  const packageRates = policy.exclusive;
  return <div className={styles.settingsGrid}><Form key={JSON.stringify([policy.start, policy.end, policy.cleaning, packageRates])} className={page.tile + ' ' + styles.policy} onSubmit={submit}>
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
    <h2>Entire resort</h2>
    <p className={styles.hint}>Exclusive bookings reserve every unit and facility. Staff can adjust the suggested price and 50% deposit for an agreed quote.</p>
    <TextField name="nightly" inputMode="decimal" defaultValue={packageRates?.nightly ? String(packageRates.nightly / 100) : ''}>
      <Label>Exclusive price per night (PHP)</Label><Input placeholder="Quote individually" />
    </TextField>
    <p className={styles.hint}>Overnight stays use the resort times above. For day events, enter a price and a separate guest limit. Leave the day price blank to disable day events.</p>
    <div className={styles.pair}>
      <TextField name="dayPrice" inputMode="decimal" defaultValue={packageRates?.day ? String(packageRates.day.price / 100) : ''}>
        <Label>Day package (PHP)</Label><Input placeholder="Disabled" />
      </TextField>
      <TextField name="guests" inputMode="numeric" defaultValue={String(packageRates?.day?.guests ?? '')}>
        <Label>Day guest limit</Label><Input />
      </TextField>
    </div>
    <div className={styles.pair}>
      <StayTimeField label="Day start" name="dayStart" initial={clockTime(packageRates?.day?.start ?? 480)} />
      <StayTimeField label="Day end" name="dayEnd" initial={clockTime(packageRates?.day?.end ?? 1020)} />
    </div>
    {error && <p role="alert">{error}</p>}
    <div className={styles.line}>
      <Link href="/accommodations" className={buttonVariants({ variant: 'outline' })}>Back to spaces</Link>
      <Button type="submit" isDisabled={saving}>Save settings</Button>
    </div>
  </Form><CategorySettings /></div>;
}
