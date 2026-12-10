'use client';

import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Description } from '@heroui/react/description';
import { FieldError } from '@heroui/react/field-error';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import { useActionState, useState, type ReactNode } from 'react';
import { updateTeam } from '../../../features/team/team-actions';
import { TeamRoleSelect, type TeamRoleOption } from '../../../features/team/team-role-select';
import { staffPasswordMinLength } from '../../../features/team/types';
import page from '../staff-page.module.css';
import styles from './team-layout.module.css';

type Feedback = { created: string } | { error: string } | null;
const defaultRole = 'reservations_staff';

export function InviteStaffTile({ roles, canCreateStaff, children }: {
  roles: TeamRoleOption[];
  canCreateStaff: boolean;
  children?: ReactNode;
}) {
  return (
    <Card className={`${page.tile} ${styles.invite}`}>
      <h2 id="invite-staff-heading">Invite staff</h2>
      {canCreateStaff ? <InviteStaffForm roles={roles} /> : null}
      {children}
    </Card>
  );
}

function InviteStaffForm({ roles }: { roles: TeamRoleOption[] }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(defaultRole);
  const [feedback, submit, isPending] = useActionState(async (_feedback: Feedback, formData: FormData): Promise<Feedback> => {
    const password = formData.get('password');
    if (typeof password !== 'string') return { error: 'Enter a password for the staff account.' };

    const error = await updateTeam({ action: 'create_staff_account', name, email, role, password });
    if (error) return { error };

    setName('');
    setEmail('');
    setRole(defaultRole);
    return { created: email.trim().toLowerCase() };
  }, null);

  return (
    <Form aria-labelledby="invite-staff-heading" className={styles.inviteForm} action={submit}>
      <TextField name="name" value={name} onChange={setName} maxLength={120} isRequired isDisabled={isPending}>
        <Label>Full name</Label>
        <Input autoComplete="off" />
        <FieldError />
      </TextField>
      <TextField name="email" type="email" value={email} onChange={setEmail} maxLength={254} isRequired isDisabled={isPending}>
        <Label>Work email</Label>
        <Input autoComplete="off" />
        <FieldError />
      </TextField>
      <TeamRoleSelect label="Role" roles={roles} value={role} onChange={setRole} isDisabled={isPending} />
      <TextField name="password" type="password" minLength={staffPasswordMinLength} maxLength={72} isRequired isDisabled={isPending}>
        <Label>Password</Label>
        <Input autoComplete="new-password" />
        <Description>Have the staff member enter at least {staffPasswordMinLength} characters during handover.</Description>
        <FieldError />
      </TextField>
      <Button type="submit" fullWidth isPending={isPending}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m4-12v6m-3-3h6" />
        </svg>
        {isPending ? 'Creating account…' : 'Create staff account'}
      </Button>
      {feedback && 'error' in feedback ? <p role="alert" className="text-sm text-danger">{feedback.error}</p> : null}
      {feedback && 'created' in feedback ? <p role="status" className={styles.inviteFeedback}>Account created for {feedback.created}.</p> : null}
    </Form>
  );
}
