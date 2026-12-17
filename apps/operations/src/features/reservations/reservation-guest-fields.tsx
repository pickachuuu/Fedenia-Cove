import { Field } from '../../components/dialogs/dialog';
import s from '../../components/dialogs/dialog.module.css';
import type { Guest } from './preview-data';

export function ReservationGuestFields({ guest, onChange }: { guest: Guest; onChange(patch: Partial<Guest>): void }) {
  return <>
    <Field label="Lead guest" maxLength={256} validate={value => value.trim() ? undefined : 'Enter the lead guest’s name.'}
      value={guest.name} set={name => onChange({ name })} />
    <div className={s.pair}>
      <Field label="Email (optional)" type="email" value={guest.email} set={email => onChange({ email })} />
      <Field label="Contact number (optional)" type="tel" maxLength={64} value={guest.phone} set={phone => onChange({ phone })} />
    </div>
  </>;
}
