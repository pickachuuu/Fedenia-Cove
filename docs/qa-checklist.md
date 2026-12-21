# Fedenia Cove booking audit · 17 December 2026

See the [20 December readiness review](operations-readiness.md) for current results, hold deadline fixes and outstanding release decisions. The counts below describe the 17 December run.

## Six fixes verified locally

- [x] **Deposit recalculation** — Shortening a two-night stay to one night confirms the booking once when the amount already paid covers the new deposit.
- [x] **Early check-in** — The server and staff portal use the Manila arrival date. Neither check-in nor checkout is allowed before arrival.
- [x] **Completed stays** — Stay details and charges are locked after checkout. Booking contact corrections remain available.
- [x] **Delivery recovery** — Scheduled emails rejected by rate limiting can retry twice while still relevant. A verified callback can resolve a missing result without resending.
- [x] **Mobile Settings** — The schedule switch shows its saved state inline. Preview email is immediately clickable at 375 × 812.
- [x] **Payment dialog** — Correct an invalid amount and click Record deposit once without leaving the field first.

## Rollout

- [ ] Apply [the recovery migration](../supabase/migrations/20261217000700_demo_email_recovery.sql) to staging, deploy `operations-demo` and `booking-schedule`, then publish the updated Operations app. Keep the test mailbox configured. Verify scheduled runs and signed callbacks before rolling out further.
- [ ] Review previously affected bookings and historic failed messages individually. The fixes do not retroactively confirm bookings, change historical bills or replay old failures.

## Verified locally

| Area | Checks passed | Evidence |
| --- | ---: | --- |
| Booking, roles, guests, payments, email, recovery and activity | 60 | [Reservation edge cases](qa-reservations.md) include 500 deterministic comparisons and three time zones. |
| Deno delivery and scheduling | 7 | [Communication tests](qa-communications.md) use signed events, simulated provider errors and two competing workers. |
| PostgreSQL and Edge integration | 15 | 14 database scenarios and one complete Edge flow. See below. |
| Browser scenarios | 28 | [Operations UI](qa-ui.md), network interruption, two recovery flows and 104 email layout combinations. |

Counts exclude parent test groups and repeated runs. Tests use fictional data. No production passwords, bookings or inboxes were used.

- [x] Build both apps, type-check all six Edge Functions and check whitespace.
- [x] Verify 17 actions across three permission sets, restricted snapshots, activity privacy, guest linkage, duplicate detection and separate profile edits.
- [x] Test cancellation, no-show, different rate types, whole-resort occupancy, cleaning buffers, hold deadlines, partial deposits, overpayment and duplicate receipts.
- [x] Run the production Operations build against local substitutes for sign-in, persistence and external services. Cover eight routes at 320, 375, 768 and 1440 px in Chromium and WebKit. Exercise keyboard dialogs, creation, permission changes and email settings.
- [x] In Chromium, test deposit through checkout, cancellation, stale concurrent editors, revocation during editing, double-click under a slow response and loss of the response after a committed save. Reload showed one booking.
- [x] Test request, change email, resend, mismatch, invalid code, valid code and return to login in Chromium and WebKit with simulated Auth.
- [x] Measure 1k, 5k and 10k synthetic reservations. At 10k the uncompressed staff snapshot was 13.11 MiB. Weekly availability took roughly 145–172 ms locally. [Performance notes](qa-performance.md) describe the fixture and limitations.

## Database and Edge evidence

- [x] Replay 15 application migrations on disposable PostgreSQL 17.12 with a minimal Supabase Auth schema. Stop the cluster, copy the database, restart from the copy and compare the booking snapshot, including communication history.
- [x] Race two independent connections on the final room. Exactly one booking and guest committed. Race a maintenance block against a booking, then reject the other change after reload.
- [x] Submit 12 payment commands against one revision. Exactly one payment and one confirmation persisted. Replay of the old revision failed.
- [x] Force a foreign-key failure after a guest insert. Guest data, revision and activity remained unchanged. Cancellation rejected a stale edit and released capacity. An expiry committed before a delayed payment prevented that payment from being recorded.
- [x] Test property isolation, denied browser roles, membership revocation and single-use invitation activation. Four scheduler claims produced one winner.
- [x] Run real booking, scheduling and webhook Edge handlers through a local Auth and RPC transport into PostgreSQL. A simulated rate limit, a lost result write, two workers, five stale saves and eight simulated signed callbacks produced exactly four delivered records for pending, confirmation, update and cancellation. External mail was intercepted.

- [x] On 20 December, verified that a payment waiting for the property lock across the deadline fails even when no expiry worker has saved yet.

## Remaining before release

- [ ] Decide whether holds shorter than an hour need reminders and whether moving a booking entirely into the past should be permitted.
- [ ] Rehearse hosted Supabase Auth, staff invitations, account recovery, expired sessions, scheduler timing and provider redelivery in a disposable staging property. The local suite excludes the hosted cron, Vault and pg_net migration.
- [ ] Check that a failed settings refresh recovers without hiding stale results.
- [ ] Repeat Firefox on a compatible host. macOS blocked its browser process here. Test physical mobile devices, touch, screen readers, zoom, table scrolling, all sort and pagination controls and real mail clients.
- [ ] Run extended concurrent browser load, poor connectivity, outages, memory soak and hosted backup restoration. Local timings are not production capacity estimates.
- [ ] Verify refund approval, payment reconciliation and cancellation policies when defined. Public self-service checkout and Maya are outside the current implementation.

## Reproduce

Use Node 26, npm, OpenSSL, Deno 2 and PostgreSQL 17 binaries on a non-root macOS or Linux account. Run at the repo root. Set PG_BIN to the directory containing initdb, pg_ctl and postgres if they are outside PATH. Tests use short-lived Unix sockets, and ports 4650–4651 and 4670–4672 on loopback. No hosted credentials are needed. Use an isolated checkout when rebuilding.

```sh
npm ci
npx playwright install chromium webkit
npm run build
npm test
npm run test:email
deno check --no-lock --config tests/database/deno.json tests/database/edge-flow.ts
npm run test:database
UI_BROWSERS=chromium,webkit npm run test:browser
npm run test:performance
```

Run `npm run test:operations` to check runtime-only staff configuration. The test build clears SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and OPERATIONS_PROPERTY_ID for that build alone. The local fixture supplies them at startup. Confirm a signed-out visit redirects to sign-in and an authenticated dashboard reload returns HTTP 200 directly.

The Deno check warms the dependency cache for the network-restricted database integration test. Browser suites use shared fixture ports and run serially. Use UI_BROWSERS=firefox for the cross-engine cases on a compatible machine. Stay and interrupted-save scenarios always use Chromium.
