'use client';

import { Button } from '@heroui/react/button';
import { Description } from '@heroui/react/description';
import { FieldError } from '@heroui/react/field-error';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import { useActionState } from 'react';
import { staffPasswordMinLength } from '../../features/team/types';
import { completeOnboarding } from './actions';

export function OnboardingForm({ tokenHash }: { tokenHash?: string }) {
  const [feedback, submit, isPending] = useActionState(completeOnboarding, null);

  return (
    <Form aria-labelledby="auth-heading" className="flex flex-col gap-4" action={submit}>
      {tokenHash && !feedback?.resume ? <input type="hidden" name="token_hash" value={tokenHash} /> : null}
      <TextField name="name" maxLength={120} isRequired isDisabled={isPending}>
        <Label>Full name</Label>
        <Input autoComplete="name" />
        <FieldError />
      </TextField>
      <TextField name="password" type="password" minLength={staffPasswordMinLength} maxLength={72} isRequired isDisabled={isPending}>
        <Label>Password</Label>
        <Input autoComplete="new-password" />
        <Description>Use at least {staffPasswordMinLength} characters.</Description>
        <FieldError />
      </TextField>
      <TextField name="password_confirmation" type="password" maxLength={72} isRequired isDisabled={isPending}>
        <Label>Confirm password</Label>
        <Input autoComplete="new-password" />
        <FieldError />
      </TextField>
      <Button className="mt-1" type="submit" fullWidth isPending={isPending}>
        {isPending ? 'Setting up your account…' : 'Set up account'}
      </Button>
      {feedback ? <p role="alert" className="text-sm text-danger">{feedback.error}</p> : null}
    </Form>
  );
}
