'use client';

import { Button, FieldError, Form, Input, Label, TextField } from '@heroui/react';
import Link from 'next/link';
import { useActionState } from 'react';
import { signIn } from '../auth-actions';

export function LoginForm() {
  const [error, action, isPending] = useActionState(signIn, null);

  return (
    <Form aria-labelledby="auth-heading" className="flex flex-col gap-4" action={action}>
      <TextField name="email" type="email" isRequired>
        <Label>Email</Label>
        <Input autoComplete="username" />
        <FieldError />
      </TextField>
      <TextField name="password" type="password" isRequired>
        <Label>Password</Label>
        <Input autoComplete="current-password" />
        <FieldError />
      </TextField>
      <Link href="/forgot-password" className="link -mt-1 self-end text-sm font-medium underline underline-offset-2">
        Forgot password?
      </Link>
      <Button className="mt-1" type="submit" fullWidth isPending={isPending}>
        {isPending ? 'Signing in…' : 'Sign in'}
      </Button>
      {error ? (
        <p className="text-sm text-danger" role="alert">{error}</p>
      ) : null}
    </Form>
  );
}
