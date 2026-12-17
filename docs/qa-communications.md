# Guest communication and staff recovery checklist

These checks use fictional data. Scheduler tests run the actual request handler with a frozen clock, in-memory RPC responses and a mock sender. Recovery tests replace authentication and membership services. No real email, credential changes or remote writes are involved.

## Passed locally

- [x] Guest identity, duplicate contact conflicts, separate booking and profile edits, missing addresses, note length and role visibility.
- [x] Confirmation, modification, cancellation and manual resend eligibility. HTML escaping, historical fallback text, room grouping and payment layout.
- [x] All 13 previews at 280, 320, 375 and 620 pixels in Chromium and WebKit with external requests blocked. Checked the image, heading, reference and horizontal overflow.
- [x] All seven scheduled notices across two concurrent invocations with an atomic mock claim. Paused and stale candidates, cancellation, missing addresses, batch size, wrong credentials, provider rejection, uncertain response and failed result write.
- [x] Signed webhook events for delivery, delay, failure, bounce and suppression. Tampering, freshness, unrelated events and a database failure followed by replay.
- [x] Password recovery requests for unknown and rate-limited users. Invalid code format, password mismatch and byte limit, active membership, rejection of consumed codes by the mock provider, failed password update and session cleanup.

## Delivery recovery verified locally

- [x] A scheduled HTTP 429 rejection allows two retries after waits of five and ten minutes. The scheduler checks the current booking, contact, settings and time window again. Competing workers cannot claim the same retry.
- [x] A corrected address can reopen a skipped scheduled message while it is still due. Previous attempts stay in history.
- [x] Direct and scheduled sends retry a failed result write once. After ten minutes the next scheduler sweep marks unresolved pending attempts as unverified. A matching signed event can resolve an early or missing result.
- [x] Uncertain outcomes, bounces and permanent failures do not trigger automatic sends. Check the provider history before any manual resend. Immediate booking confirmations retain their manual resend workflow.

## Open checks and risks

- [ ] Firefox launch stalled locally before the first preview. Repeat with `UI_BROWSERS=firefox` on a working Playwright Firefox install.

- [ ] A 30-minute unpaid hold returned only pending and expired at five-minute intervals. Reminders start after one hour. Confirm short holds should skip reminders.
- [ ] Validate the actual scheduler, overlapping workers, provider webhook retries, paused settings and status persistence in a disposable integration environment. The [database suite](qa-checklist.md) covers claim locking and signed callback replay in local PostgreSQL. Hosted cron timing remains unverified.
- [ ] With explicit test account approval, test staff recovery end to end with a delivered code, expiration, reuse, inactive membership and fresh sign-in. Check inbox rendering in actual mail clients separately.

## Repeat

Run from the repository root with Node 26, Playwright Chromium and WebKit, and Deno 2. The Deno commands assume cached dependencies. They need no runtime network or environment permissions.

```sh
node --test apps/operations/src/app/forgot-password/recovery.test.mjs supabase/functions/operations-demo/{resend,communications,guests,guest-edges,email-templates}.test.mjs
UI_BROWSERS=chromium,webkit node --test tests/operations/email-previews.test.mjs
deno test --cached-only --no-lock --config supabase/functions/booking-schedule/deno.json supabase/functions/booking-schedule
deno test --cached-only --no-lock --config supabase/functions/booking-delivery/deno.json supabase/functions/booking-delivery
```
