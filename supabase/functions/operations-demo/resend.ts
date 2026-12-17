import { z } from 'zod';
import { bookingEmailHtml, bookingHeader } from '../_shared/demo/booking-email.ts';
import type { Communication } from '../_shared/demo/communications.ts';

export function configuredMailbox(value?: string) {
  return z.email().safeParse(value?.trim()).data;
}

type Delivery = { status: 'accepted'; providerId: string } | { status: 'failed' | 'unknown'; reason: string; retryable?: boolean };

export async function sendTestConfirmation(message: Communication, key: string | undefined, testMailbox: string | undefined,
  request: typeof fetch = fetch): Promise<Delivery> {
  if (!key?.trim()) return { status: 'failed', reason: 'Missing booking email credentials.' };
  if (!testMailbox || configuredMailbox(testMailbox) !== testMailbox || message.status !== 'pending' || message.testRecipient !== testMailbox) {
    return { status: 'failed', reason: 'Invalid test destination or status.' };
  }
  try {
    const response = await request('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + key.trim(), 'Content-Type': 'application/json',
        'Idempotency-Key': 'booking-confirmation/' + message.id },
      body: JSON.stringify({
        from: 'Fedenia Cove <reservations@auth.fedeniacove.com>',
        to: [testMailbox],
        tags: [{ name: 'booking_attempt', value: message.id }],
        subject: '[TEST] ' + message.subject,
        text: 'TEST EMAIL — Sample booking only\n\n' + message.body + '\n\nAll times are Philippine time (UTC+8).',
        html: bookingEmailHtml(message),
        attachments: [bookingHeader],
      }),
    });
    if (!response.ok) {
      // Only a definite rate-limit refusal can reopen a scheduled slot.
      if (response.status === 429) return { status: 'failed', reason: 'Resend returned HTTP 429.', retryable: true };
      return { status: response.status >= 500 ? 'unknown' : 'failed', reason: 'Resend returned HTTP ' + response.status + '.' };
    }
    const data = await response.json();
    if (typeof data?.id === 'string' && data.id) return { status: 'accepted', providerId: data.id };
  } catch {
    // Network failure may happen after Resend has accepted the message.
  }
  return { status: 'unknown', reason: 'Could not verify acceptance. Check Resend before retrying.' };
}

// Retry persistence only. Never repeat the provider request after an uncertain outcome.
export async function saveDeliveryResult(write: () => PromiseLike<{ error: unknown; data: unknown }>) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error, data } = await write();
      if (!error) return data === true;
    } catch {
      // A transport failure may also occur after the write committed.
    }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 250));
  }
  return false;
}
