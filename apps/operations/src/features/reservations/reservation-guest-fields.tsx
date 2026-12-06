import { FieldError } from '@heroui/react/field-error';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import type { Guest } from './preview-data';
import styles from './reservation-dialog.module.css';

export function readReservationGuest(form: FormData): Guest {
  return {
    name: String(form.get('name') ?? '').trim(),
    email: String(form.get('email') ?? '').trim(),
    phone: String(form.get('phone') ?? '').trim(),
  };
}

export function ReservationGuestFields({ guest }: { guest?: Guest }) {
  return (
    <>
      <TextField name="name" defaultValue={guest?.name} isRequired>
        <Label>Lead guest</Label>
        <Input autoComplete="off" />
        <FieldError />
      </TextField>
      <TextField name="email" type="email" defaultValue={guest?.email}>
        <Label>Email <span className={styles.optional}>(optional)</span></Label>
        <Input autoComplete="off" />
        <FieldError>Enter a valid email address.</FieldError>
      </TextField>
      <TextField name="phone" type="tel" defaultValue={guest?.phone}>
        <Label>Contact number <span className={styles.optional}>(optional)</span></Label>
        <Input autoComplete="off" />
        <FieldError />
      </TextField>
    </>
  );
}
