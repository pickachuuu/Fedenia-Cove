'use client';
import { CatalogSettings } from './catalog-settings';
import { RatesPolicies } from './rates-policies';

import { EmailTemplates } from './email-templates';
import { SettingsSkeleton } from './settings-skeleton';
import { CategorySettings } from './category-settings';
import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { Tabs } from '@heroui/react/tabs';
import { TextField } from '@heroui/react/textfield';
import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { clockTime, defaultPolicy, parseDepositAmount, readTime, validMinute } from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { StayTimeField } from '../../../features/reservations/stay-time-field';
import { useMobile } from '../use-mobile';
import { moduleIcons } from '../module-icons';
import page from '../staff-page.module.css';
import styles from './settings.module.css';

const sections = {
  booking: { label: 'Booking', detail: 'Stay times & packages', icon: moduleIcons.reservations },
  rates: { label: 'Rates', detail: 'Pricing rules & policies', icon: moduleIcons.payments },
  extras: { label: 'Extras', detail: 'Guest fees & add-ons', icon: 'M3 4h9l9 9-8 8-10-10z M8 8h.01' },
  promotions: { label: 'Promotions', detail: 'Discount codes & usage', icon: 'M5 19 19 5M9 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm10 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z' },
  categories: { label: 'Spaces', detail: 'Space categories', icon: moduleIcons.spaces },
  email: { label: 'Email', detail: 'Templates & reminders', icon: 'M3 5h18v14H3z M3 6l9 7 9-7' },
};

export function ResortSettings() {
  const mobile = useMobile();
  const [section, setSection] = useState('booking');
  useEffect(() => {
    function syncSection() {
      const key = location.hash.slice(1);
      setSection(Object.hasOwn(sections, key) ? key : 'booking');
    }
    syncSection();
    window.addEventListener('hashchange', syncSection);
    return () => window.removeEventListener('hashchange', syncSection);
  }, []);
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

  if (pending) return <SettingsSkeleton />;
  if (!enabled) return <p>Resort settings are unavailable.</p>;
  const packageRates = policy.exclusive;
  return (
    <Tabs className={styles.settings} orientation={mobile ? "horizontal" : "vertical"} variant="secondary" selectedKey={section} onSelectionChange={key => {
      setSection(String(key));
      history.replaceState(history.state, '', '#' + key);
    }}>
      <Tabs.List className={page.tile + ' ' + styles.tabs} aria-label="Resort settings">
        {Object.entries(sections).map(([id, { label, detail, icon }]) => (
          <Tabs.Tab key={id} id={id} className={styles.tab} aria-label={label}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={icon} />
            </svg>
            <span>{label}<small>{detail}</small></span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {/* Keep unsaved edits when staff switch sections. */}
      <Tabs.Panel id="booking" shouldForceMount className={styles.panel}>
        <Form key={JSON.stringify([policy.start, policy.end, policy.cleaning, packageRates])} className={page.tile + ' ' + styles.policy} onSubmit={submit}>
          <div>
            <h2>Booking defaults</h2>
            <p className={styles.hint}>{previewId ? 'Temporary settings will be discarded when you switch back.' : 'Times are local to the resort. Changes apply to new bookings and preserve custom space settings.'}</p>
          </div>
          <div className={styles.fields}>
            <StayTimeField label="Overnight check-in" name="start" initial={clockTime(policy.start)} />
            <StayTimeField label="Checkout" name="end" initial={clockTime(policy.end)} />
            <TextField name="cleaning" defaultValue={String(policy.cleaning)} inputMode="numeric" isRequired>
              <Label>Cleaning time (min)</Label><Input />
            </TextField>
          </div>
          <p className={styles.hint}>Cleaning time blocks the unit after checkout. Enter 0 for immediate availability.</p>
          <div className={styles.subheading}>
            <h2>Entire resort</h2>
            <p className={styles.hint}>Exclusive bookings reserve all spaces. Staff can adjust the price and 50% deposit for each quote.</p>
          </div>
          <div className={styles.fields}>
            <TextField name="nightly" inputMode="decimal" defaultValue={packageRates?.nightly ? String(packageRates.nightly / 100) : ''}>
              <Label>Nightly price (PHP)</Label><Input placeholder="By quote" />
            </TextField>
            <TextField name="dayPrice" inputMode="decimal" defaultValue={packageRates?.day ? String(packageRates.day.price / 100) : ''}>
              <Label>Day package (PHP)</Label><Input placeholder="Disabled" />
            </TextField>
            <TextField name="guests" inputMode="numeric" defaultValue={String(packageRates?.day?.guests ?? '')}>
              <Label>Day guest limit</Label><Input />
            </TextField>
            <p className={styles.hint}>Overnight stays use the times above. Leave the day price blank to disable day events.</p>
            <StayTimeField label="Day start" name="dayStart" initial={clockTime(packageRates?.day?.start ?? 480)} />
            <StayTimeField label="Day end" name="dayEnd" initial={clockTime(packageRates?.day?.end ?? 1020)} />
          </div>
          <div className={styles.actions}>
            {error && <p role="alert">{error}</p>}
            <Button className={styles.save} type="submit" isDisabled={saving}>Save settings</Button>
          </div>
        </Form>
      </Tabs.Panel>
      <Tabs.Panel id="rates" shouldForceMount className={styles.panel}>
        <RatesPolicies key={policy.terms?.version ?? 1} />
      </Tabs.Panel>
      <Tabs.Panel id="extras" shouldForceMount className={styles.panel}><CatalogSettings /></Tabs.Panel>
      <Tabs.Panel id="promotions" shouldForceMount className={styles.panel}><CatalogSettings promotions /></Tabs.Panel>
      <Tabs.Panel id="categories" shouldForceMount className={styles.panel}><CategorySettings /></Tabs.Panel>
      <Tabs.Panel id="email" shouldForceMount className={styles.panel}><EmailTemplates /></Tabs.Panel>
    </Tabs>
  );
}
