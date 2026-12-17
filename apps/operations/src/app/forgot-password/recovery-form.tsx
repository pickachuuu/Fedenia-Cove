'use client';

import { Button, FieldError, Form, Input, Label, TextField } from '@heroui/react';
import Link from 'next/link';
import { useActionState } from 'react';
import { staffPasswordMinLength } from '../../features/team/types';
import { recoverPassword } from './actions';

export function RecoveryForm() {
  const [state, submit, busy] = useActionState(recoverPassword, { step: 'request' });
  const verify = state.step === 'verify';
  return (
    <Form aria-labelledby="auth-heading" className="flex flex-col gap-4" action={submit}>
      {state.step === 'done' ? <p role="status">Your password has been reset. Sign in with your new password.</p> : <>
        {verify ? <>
          <input type="hidden" name="email" value={state.email} />
          <p className="text-sm text-muted" role="status">If {state.email} has an account, you’ll receive a one-time code. Check your spam folder too.</p>
          <TextField name="code" isRequired inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10}>
            <Label>Reset code</Label><Input autoComplete="one-time-code" /><FieldError />
          </TextField>
          <TextField name="password" type="password" minLength={staffPasswordMinLength} maxLength={72} isRequired>
            <Label>New password</Label><Input autoComplete="new-password" /><FieldError />
            <p className="text-sm text-muted">Use at least {staffPasswordMinLength} characters.</p>
          </TextField>
          <TextField name="confirmation" type="password" maxLength={72} isRequired>
            <Label>Confirm password</Label><Input autoComplete="new-password" /><FieldError />
          </TextField>
        </> : <TextField name="email" type="email" defaultValue={state.email} isRequired>
          <Label>Email</Label><Input autoComplete="email" /><FieldError />
        </TextField>}
        {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
        <Button name="intent" value={verify ? 'verify' : 'request'} type="submit" fullWidth isPending={busy}>
          {verify ? 'Reset password' : 'Send reset code'}
        </Button>
        {verify && <Button variant="outline" type="submit" formNoValidate name="intent" value="change" isDisabled={busy}>
          Change email or request another code
        </Button>}
      </>}
      <Link href="/login" className="link self-start text-sm font-medium underline underline-offset-2">Back to sign in</Link>
    </Form>
  );
}
