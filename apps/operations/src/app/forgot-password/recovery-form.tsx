'use client';

import { Button, FieldError, Form, Input, Label, TextField } from '@heroui/react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

export function RecoveryForm() {
  const [showPreviewMessage, setShowPreviewMessage] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowPreviewMessage(true);
  }

  return (
    <Form aria-labelledby="auth-heading" className="flex flex-col gap-4" method="post" onSubmit={handleSubmit}>
      <TextField name="email" type="email" isRequired>
        <Label>Email</Label>
        <Input autoComplete="email" />
        <FieldError />
      </TextField>
      <Button className="mt-1" type="submit" fullWidth>Send reset link</Button>
      {showPreviewMessage ? (
        <p className="text-sm text-muted" role="status">Password reset emails will be available when email delivery is connected.</p>
      ) : null}
      <Link href="/login" className="link self-start text-sm font-medium underline underline-offset-2">
        Back to sign in
      </Link>
    </Form>
  );
}
