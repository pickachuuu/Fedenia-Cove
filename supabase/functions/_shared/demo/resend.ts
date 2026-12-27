import { Buffer } from 'node:buffer';
import { emailCovers } from './email-covers.ts';
import type { emailMedia } from './email-media.ts';
import { z } from 'zod';
import { bookingCove, bookingEmailHtml, bookingHeader } from './booking-email.ts';
import type { Communication } from './communications.ts';

export function configuredMailbox(value?: string) {
  return z.email().safeParse(value?.trim()).data;
}

type Delivery = { status: 'accepted'; providerId: string } | { status: 'failed' | 'unknown'; reason: string; retryable?: boolean };

export async function sendTestConfirmation(message: Communication, key: string | undefined, testMailbox: string | undefined,
  request: typeof fetch = fetch, media?: ReturnType<typeof emailMedia>): Promise<Delivery> {
  if (!key?.trim()) return { status: 'failed', reason: 'Missing booking email credentials.' };
  if (!testMailbox || configuredMailbox(testMailbox) !== testMailbox || message.status !== 'pending' || message.testRecipient !== testMailbox) {
    return { status: 'failed', reason: 'Invalid test destination or status.' };
  }
  try {
    const attachments = [bookingHeader];
    const covers: (string | undefined)[] = [];
    if (media) {
      // A missing or slow thumbnail must not delay the booking confirmation indefinitely.
      const ids = emailCovers(message, media.rooms);
      const timeout = AbortSignal.timeout(3000);
      const deadline = new Promise<undefined>(resolve => timeout.addEventListener('abort', () => resolve(undefined), { once: true }));
      await Promise.all(ids.map(async (id, index) => {
        if (!id) return;
        try {
          const bytes = await Promise.race([media.thumbnail(id), deadline]);
          if (!bytes?.length) return;
          const cid = 'room-' + index;
          attachments.push({ filename: cid + '.webp', content_id: cid, content: Buffer.from(bytes).toString('base64') });
          covers[index] = 'cid:' + cid;
        } catch { /* Keep the room name and quantity without a broken image. */ }
      }));
      covers.length = ids.length;
    }
    const manageUrl = message.body.includes('Manage Booking') && typeof Deno !== 'undefined'
      ? new URL('/manage-booking/', Deno.env.get('DEMO_WEBSITE_ORIGIN') ?? 'http://localhost:4321').href
      : undefined;
    const html = bookingEmailHtml(message, 'email', covers, manageUrl);
    if (html.includes(`src="cid:${bookingCove.content_id}"`)) attachments.push(bookingCove);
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
        html,
        attachments,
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

// Only pass a newly created attempt. The revision winner owns the provider call.
export async function commitWithConfirmation(
  message: Communication | Communication[] | undefined,
  key: string | undefined,
  mailbox: string | undefined,
  commit: () => Promise<boolean>,
  finish: (id: string, outcome: Delivery) => PromiseLike<{ error: unknown; data: unknown }>,
  request: typeof fetch = fetch,
  media?: ReturnType<typeof emailMedia>,
) {
  const pending = (Array.isArray(message) ? message : message ? [message] : [])
    .filter(item => item.status === 'simulated' && key?.trim() && configuredMailbox(mailbox));
  for (const item of pending) {
    item.status = 'pending';
    item.testRecipient = configuredMailbox(mailbox);
  }
  if (!await commit()) return { committed: false, resultSaved: false };
  if (!pending.length) return { committed: true, resultSaved: false };

  const saved = await Promise.all(pending.map(async item => {
    const outcome = await sendTestConfirmation(item, key, item.testRecipient, request, media);
    const resultSaved = await saveDeliveryResult(() => finish(item.id, outcome));
    if (resultSaved) Object.assign(item, outcome);
    else console.error('Booking email status not saved', { id: item.id });
    return resultSaved;
  }));
  return { committed: true, resultSaved: saved.every(Boolean) };
}
