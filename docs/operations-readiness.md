# Operations readiness review · 20 December 2026

**Next milestone: Maya sandbox integration.** The current build supports staff rehearsals and simulated checkout. The [development proxy](../apps/website/demo-checkout.mjs) accepts simulated payment outcomes. The [staff handler](../supabase/functions/operations-demo/index.ts) seeds fictional records on first use. Keep both paths isolated from live inventory.

## Changes to stage together

1. Apply the [deadline migration](../supabase/migrations/20261220000100_demo_hold_deadline.sql) to a disposable staging property. It rechecks pending holds against database wall time after taking the property lock. A rejected save returns the existing conflict response before sending any confirmation.
2. Redeploy Operations and the operations-demo function. Staff edits now preserve the website checkout deadline. Review any existing pending website reservations with missing deadlines individually. This patch leaves historical records unchanged.
3. Rehearse a one-room hold. Edit the party size in Operations, wait ten minutes and attempt payment. Expect an expired hold, no new receipt or confirmation, and one available unit. Repeat before expiry with simultaneous staff and simulated website payments. Expect one deposit, one confirmation and one booking. Check the balance after reload.

## Outstanding work before live operations

The sandbox integration can proceed alongside these items.

| Area | Current behavior | Acceptance check |
| --- | --- | --- |
| Refunds and corrections | Cancellation retains deposits and tells staff to handle refunds separately. Shortening a paid stay can leave an excess payment. | Link each adjustment to its receipt. Require admin approval for refunds, prevent amounts above the refundable balance and retain actor, reason, status and history. Test partial refunds and duplicate submissions. |
| Payment reconciliation | [Receipts](../supabase/functions/_shared/demo/workspace.ts) are checked for duplicates within a booking only. | Define unique references per payment source. Compare daily collections, corrections and refunds with actual receipts. Route unmatched amounts and late payments to a named reviewer. |
| Inventory and terms | Ordinary stays use a [fixed half deposit](../supabase/functions/_shared/demo/preview-data.ts). The demo does not capture a policy version or a nightly price breakdown. | Approve inventory, opening date, nightly rate overrides, deposit, cancellation and no-show terms. Verify a subsequent policy or rate change preserves each booking's agreed terms. Decide how to handle backdated edits and unpaid staff bookings without deadlines. |
| Live data and recovery | Demo records, sample references and test mailboxes remain in use. The staff snapshot grows with all reservations. | Start with an approved empty production catalog. Rehearse migration, restoration, staff invitations, revocation, session expiry, password reset, hosted scheduling and email delivery on staging. Verify that expired website holds are identified correctly in staff history. |

## Maya sandbox acceptance tests

Keep the simulator separate. Persist provider attempts and event identifiers. Test server-verified success, wrong amount or currency, duplicates, delayed and out-of-order callbacks, abandoned redirects, expiry during payment, refunds and settlement in the provider sandbox. A late payment must enter review without taking a room back. Verify that a failed confirmation email can be recovered without a second charge.

## Five layers of local testing

Follow the [tool prerequisites](qa-checklist.md#reproduce) and run the suite from the repository root. It builds Operations before the browser checks. Keep the browser suites serial because they share fixture ports.

```sh
UI_BROWSERS=chromium,webkit npm run test:operations
```

| Layer | Command | What a failure can reveal |
| --- | --- | --- |
| Unit | `npm test` | Pricing, dates, assignments, role decisions, activity privacy and checkout state transitions |
| Integration | `npm run test:database` and `npm run test:email` | Migration failures, lock races, rollback, email dispatch and signed delivery events |
| API | `npm run test:api` | [HTTP contracts](../tests/system/api.test.mjs) for staff, availability and simulated checkout, including denied requests, a lost payment response after commit and concurrent retries |
| System | `npm run test:system` | [One stay across two browser sessions](../tests/system/stay.test.mjs), with independent SQL assertions for money, confirmation count, audit order and actor |
| End to end | `npm run test:browser` | Staff workflows, small screens, permissions, recovery, network failures and repeated clicks |

The API and system tests run Deno on loopback with external delivery disabled. The local adapter substitutes Supabase Auth and the PostgREST transport. Membership, permissions, reservation changes and SQL writes use the real handlers and migrated database. No Maya account or network calls to a payment provider are involved. A sandbox run should repeat the same database assertions using a verified provider result.

## Local evidence

Use the [reproduction commands](qa-checklist.md#reproduce). Counts are runner totals including parent groups.

- 85 Node checks, seven Deno delivery and scheduling tests, and type checks for all ten Edge entry points.
- Seven HTTP scenarios in two groups and one browser-to-database stay.
- 18 PostgreSQL and Edge checks including [the staff and website race](../tests/database/checkout.test.mjs), [lock wait across expiry](../tests/database/booking.test.mjs), maintenance versus the final room and cold-copy restoration. Hosted cron, Vault and pg_net are excluded.
- 43 Chromium and WebKit checks covered sign-in, recovery, permissions, reservation changes, interrupted saves, photos, email previews, mobile layouts and checkout. After an intermittent WebKit resize error, the register and calendar now defer observed height changes to the next frame. An additional WebKit UI run passed. These fast browser tests use the production Operations build with loopback Auth and persistence substitutes. The separate system test connects Chromium to migrated PostgreSQL through Next.js and the Edge handler. A full hosted browser-to-provider run remains outstanding. macOS prevented Firefox from launching.
- At 10,000 synthetic bookings, a weekly availability calculation took 139–154 ms across two runs and the uncompressed snapshot was 13.81 MiB. Measure network transfer, concurrent staff saves and sustained load on staging before using these timings for capacity decisions.
