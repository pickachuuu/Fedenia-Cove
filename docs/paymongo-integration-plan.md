# PayMongo for Fedenia Cove guest bookings

31 December 2026 · Test mode only · Hosted acceptance pending

Start with [PayMongo Hosted Checkout](https://docs.paymongo.com/docs/payment-channels-hosted-checkout) in test mode for new website reservations. Keep the existing [PMS rules](booking-system-plan.md) for pricing, inventory and staff permissions. The first proof should collect one overnight deposit against one held room. Expand to full payments, day visits and combined bookings before enabling those paths. Leave staff receipts, booking changes and automated refunds outside the first proof.

## Staging setup

The implementation accepts only test credentials. Keep the test project isolated from live inventory, guest data and the simulator. Use a separate merchant test account or organization dedicated to this property. Do not reuse a payment namespace across properties.

1. Verify the staging project and `OPERATIONS_PROPERTY_ID` match both apps. Apply migrations in order, including `20261231000100_paymongo.sql` and `20261231000200_payment_cron.sql`. Provision a disposable property with a staff membership and published test inventory. For a blank test project initialize the workspace before enabling provider mode. Automatic demo seeding is disabled while provider mode is configured.
2. Configure Supabase Edge secrets from the table below. Start with new checkout creation disabled. Deploy `booking-checkout`, `paymongo-webhook`, `payment-reconciliation`, `operations-payments`, `operations-demo`, `guest-checkout` and `guest-availability` with the repository function settings. Remove `DEMO_CHECKOUT_KEY` from staging. Use the Operations reservation workspace with the same Supabase project.
3. In the PayMongo test dashboard register the public HTTPS endpoint ending in `/functions/v1/paymongo-webhook` for `checkout_session.payment.paid` and `payment.refund.updated`. Copy its signing secret into Edge secrets. Use the webhook secret specific to this endpoint. Keep the test clock synchronized for the five-minute signature window.
4. In Supabase Vault set `fedenia_booking_url` to the project's HTTPS origin without a trailing slash and `fedenia_payment_schedule_key` to the same random secret as `PAYMENT_SCHEDULE_KEY`. Check that pg_cron, pg_net and Vault are available and the job `fedenia-payment-reconciliation` runs each minute. Inspect HTTP responses as well as cron history. An absent Vault entry causes no HTTP request.
5. Build the staging site with `PUBLIC_PAYMONGO_MODE=test`, `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Keep the site's production booking closure intact. Set `ONLINE_PAYMENTS_ENABLED=true` only after the signed destination, test inbox and recovery worker are ready. Open `/book/` on the configured origin.
6. To pause, set `ONLINE_PAYMENTS_ENABLED=false`. Keep credentials, webhook, status and worker endpoints active. Resolve outstanding attempts before rotating merchant configuration, disabling the scheduler or changing the property.

| Edge secret | Value |
| --- | --- |
| `PAYMONGO_MODE` | `test`. This build rejects live mode and live keys. |
| `PAYMONGO_MERCHANT_ID` | Stable PayMongo organization ID matching `organization_id` when provided. |
| `PAYMONGO_SECRET_KEY` | Server-only `sk_test_` key. |
| `PAYMONGO_WEBHOOK_SECRET` | Signing secret from the test endpoint. |
| `PAYMONGO_PAYMENT_METHODS` | Enabled subset of `gcash,paymaya,card,qrph`. |
| `BOOKING_WEBSITE_ORIGIN` | Exact HTTPS staging origin. Loopback HTTP is supported for local testing. |
| `PAYMENT_SCHEDULE_KEY` | Dedicated random scheduler bearer secret. |
| `ONLINE_PAYMENTS_ENABLED` | Defaults to disabled. |
| `BOOKING_TEST_RECIPIENT`, `RESEND_BOOKINGS_API_KEY`, `DEMO_WEBSITE_ORIGIN` | Controlled test inbox, Resend secret and matching staging origin. Use the inbox address as the fictional guest's email when testing private lookup. |

### Operations and recovery

Open **Reservations → Payments**. Filter by Manila collection date, reference, payment or refund ID. Unresolved items from other dates stay visible. Daily totals use the provider transaction date and include uncredited PHP charges. Compare fees, successful refunds and expected net against the same transaction period in the dashboard. Save the settlement reference and amount as a manual comparison. Settlement dates may differ from booking and payment dates.

- The Resort Admin approves and executes refunds in the [PayMongo Dashboard](https://docs.paymongo.com/docs/payment-acceptance-refunds). Check the method's refund window and partial-refund restrictions first. Use **Check PayMongo refunds** if delivery is missing. Only succeeded refunds reduce the booking credit. For a partial refund on a combined payment enter the amount in pesos for each reference, including zero. Allocations must balance and fit the remaining original credits.
- Investigate unmatched or late payments before closing a review. Record the resolution and evidence. Closing a review never books inventory or transfers funds. Staff cannot close reviews or access fees and settlement data.
- Check unresolved attempts and event backlog after deployments. Investigate repeated worker failures, mismatched provider IDs, failed mail and webhook delivery errors. For a lost create response, the worker retries the stored request and key for up to 23 hours. After that, investigate the original reference in PayMongo before taking any further payment.
- Test-mode guest lookup is read-only. Simulated payments, paid changes, staff payment links, automatic refund initiation and live sales are outside this rollout.

### Verification

Run `npm test`, `npm run test:database`, `npm run test:api`, `npm run test:email`, build both apps and run `npm run test:system` using the [local prerequisites](qa-checklist.md#reproduce). The local integration tests use a disposable PostgreSQL database, real handlers, signed fixtures and an intercepted provider. They cannot verify merchant configuration, hosted webhook delivery, cron or settlement.

Before releasing, repeat the acceptance scenarios below in the hosted test environment for every enabled method. Verify the real dashboard totals, webhook envelope, payment and refund identifiers, receipt emails and expiry behavior. Use only test instruments. Keep live payments disabled pending separate production approval and engineering review.

## Original integration gap assessment

| Current behavior | Gap for PayMongo |
| --- | --- |
| The [Astro proxy](../apps/website/demo-checkout.mjs) runs only on localhost. [Checkout](../apps/website/src/components/Checkout.tsx) sends a simulated outcome and remembers a private token in session storage. | Provide a deployable guest API with request limits, hold abuse controls and token-scoped status. Keep the simulator on separate demo data. Exclude simulated success from every provider-backed endpoint, including [Manage Booking](../supabase/functions/guest-checkout/manage.ts). |
| [Guest checkout](../supabase/functions/guest-checkout/checkout.ts) checks quotes, holds rooms for ten minutes and supports linked stay and visit references. | Save an immutable payment attempt tied to the exact holds. The provider callback has no guest token. It needs its own server-side lookup. |
| The [database deadline check](../supabase/migrations/20261220000100_demo_hold_deadline.sql) checks wall time after locking. A late simulated success creates a staff review. | Commit provider receipts, allocations, reservation changes, audit and confirmation work under the same lock. Track every distinct payment even after a review closes or staff confirm the booking. |
| [Operations](../supabase/functions/operations-demo/actions.ts) records manual refunds. [Readiness tests](operations-readiness.md) cover simulated payments and test mail. | Recording a refund or closing a review moves no funds. Reconcile actual provider transactions, fees, refunds and settlements. Remove demo seeding and isolate test mail before launch. |

## Proposed transaction flow

1. **Hold and price.** Reuse the server quote and atomic inventory check. Accept the guest's choice of deposit or full payment. Derive the amount in PHP centavos from saved reservations and policy. Preserve the no-payment path for free bookings. Store the attempt before contacting PayMongo. Keep network calls outside database locks.
2. **Create one session.** In a Supabase Edge Function, use a test secret with `POST /v2/checkout_sessions`. Send the amount due as one line item, an opaque attempt ID as `reference_number`, enabled methods and fixed return URLs. Keep credentials, private booking tokens and guest details out of URLs. Use the same [Idempotency-Key](https://docs.paymongo.com/reference/idempotent-requests) and identical request on a timeout. Enforce one open attempt per checkout group in Postgres. Save the session ID before returning the hosted URL. Recover ambiguous creates with the same key and expire any session created after the hold ended.
3. **Receive payment independently of the browser.** A dedicated webhook Edge Function verifies [Paymongo-Signature](https://docs.paymongo.com/docs/developer-tools-webhook-setup-management) against the raw body using the webhook secret, timestamp and mode-specific signature (`te` in test, `li` in live). Reject invalid signatures, stale timestamps and mode mismatches. Persist verified events durably before acknowledging with 2xx. Retry processing from the database. Keep unneeded billing data out of logs and storage.
4. **Apply a verified receipt once.** For `checkout_session.payment.paid`, match the session ID, attempt reference, mode, paid payment ID, currency and gross amount. Ignore failed entries in the payments array. Lock the attempt and affected reservations, recheck the saved quote, deposit history, linked records, hold deadline and visit cutoff. If valid, record one receipt, allocate it across references, confirm all affected records and enqueue confirmation work in one transaction. A ₱5,000 deposit credits ₱5,000 even when the merchant receives less. Retry email separately.
5. **Show the result.** Both success and cancel redirects read private server status. While verification is outstanding, show “Checking payment” and discourage another payment. Support recovery when session storage is missing through verified email access. A closed tab must have no effect on fulfillment.
6. **Expire and reconcile.** [PayMongo sessions have no default expiry](https://docs.paymongo.com/docs/payment-channels-key-concepts). Schedule explicit expiry on cancellation, deadline or staff changes that invalidate the quote. Stop counting expired inventory independently. If expiry returns 400 because payment is processing or paid, retrieve provider state and reconcile before offering another session. Periodically retrieve unresolved sessions to recover missed webhooks through the same receipt logic. Keep this work running when new bookings are paused.

### Minimum private records

- **Attempt** stores property, environment, checkout group, references and amounts per reservation, quote snapshot, plan, currency, deadline, creation key, session ID, state and next retry. Keep payment state separate from booking status.
- **Event inbox** enforces uniqueness by provider account, environment and event ID. Track processing outcome and retry time. An event arriving before session persistence waits for matching.
- **Receipts and allocations** enforce uniqueness by provider account, environment and payment ID, even across different events. Allocations must sum to the gross payment. Link refund IDs and amounts to the original receipt. Never count a linked stay and visit as two provider charges.

### Exception decisions

| Situation | Required outcome |
| --- | --- |
| Same receipt arrives twice or an older failure follows success | Acknowledge without another credit, email or status reversal. |
| Payment is verified after expiry, cancellation, reassignment or a competing staff payment | Preserve the money record and open an Operations review. Never reclaim a room or automatically add a second credit. Even an earlier provider timestamp cannot override the database deadline. |
| Unknown session, wrong amount or currency, changed quote or second distinct charge | Quarantine for reconciliation, alert staff and withhold automatic confirmation. A new charge needs its own review. |
| Browser abandons checkout or the provider is unreachable | Enforce the local deadline, retry provider cleanup and surface unresolved attempts to staff. |

## Delivery and acceptance

1. **Prove the database rules first.** Use an isolated test property and fixtures. Race two guests for the last unit, staff payment against provider success, duplicate event IDs, different events for one payment, and a lock held past expiry. Force rollback and replay. Assert inventory, gross credit, balance, audit and confirmation counts in SQL.
2. **Connect PayMongo test mode.** Exercise one deposit with a real hosted test session and signed callback. Test invalid signatures, wrong mode, lost create response, webhook before redirect and after redirect, closed browser, cancellation during processing and a missed webhook. Verify each selected payment method. No live keys or real guest data.
3. **Expand coverage.** Test full payment, day-use cutoff, one charge split across two references, delayed mail and a second charge after review closure. Block unsupported payment paths in the server API. Handle paid booking changes separately with their own quote and deadline.
4. **Prepare live operations.** Confirm resort ownership of the merchant and settlement accounts, enabled methods, deposit policy, booking lead time, fees, refund terms and dispute owner. PayMongo [markets resort deposits](https://www.paymongo.com/solutions/hospitality-leisure) and [restricts travel reservation services](https://www.paymongo.com/restricted-businesses). Confirm direct-booking classification with onboarding and obtain written approval if applicable. Rehearse an admin-approved refund, reconcile gross receipts against fees, refunds and net payouts, and assign daily exception review. Verify production data isolation, secrets, alerts, delivery and the ability to pause new sessions without dropping callbacks.
