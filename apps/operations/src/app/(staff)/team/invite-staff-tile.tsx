'use client';

import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import { toast } from '@heroui/react/toast';
import { useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { updateTeam } from '../../../features/team/team-actions';
import { TeamRoleSelect, type TeamRoleOption } from '../../../features/team/team-role-select';
import page from '../staff-page.module.css';
import styles from './team-layout.module.css';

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
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(defaultRole);
  const [isPending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    startTransition(async () => {
      const error = await updateTeam({ action: 'send_invitation', email, role });
      if (error) {
        toast.danger(error);
        return;
      }

      toast.success(`Invitation sent to ${email.trim().toLowerCase()}.`);
      setEmail('');
      setRole(defaultRole);
    });
  }

  return (
    <Form aria-labelledby="invite-staff-heading" className={styles.inviteForm} method="post" onSubmit={submit} validationBehavior="aria">
      <TextField name="email" type="email" value={email} onChange={setEmail} maxLength={254} isRequired isDisabled={isPending}>
        <Label>Work email</Label>
        <Input autoComplete="off" />
      </TextField>
      <TeamRoleSelect label="Role" roles={roles} value={role} onChange={setRole} isDisabled={isPending} />
      <Button type="submit" fullWidth isPending={isPending}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m4-12v6m-3-3h6" />
        </svg>
        {isPending ? 'Sending invite…' : 'Send invite'}
      </Button>
    </Form>
  );
}
