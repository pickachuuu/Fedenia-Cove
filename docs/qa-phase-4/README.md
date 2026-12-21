# Fedenia Cove · Phase 4 readiness review

**21 December 2026 · Staff sign-in fixed and verified locally.** All four earlier fixes held. Isolated Maya sandbox work can continue. Live payments and real guest messaging remain unverified.

## Clean-build regression and fix

**Original failure** — Build the previous version of Operations without SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and OPERATIONS_PROPERTY_ID, then run the local staff system test. The fixture supplies all three at startup. After sign-in the dashboard redirects to /login, which redirects back to / until the browser stops. The guest checkout system test still passed.

Next.js generated static staff pages when the build lacked configuration. The [session lookup](../../apps/operations/src/lib/staff-session.ts) can exit before reading request cookies. A rebuild with local mock settings generated dynamic staff pages and returned HTTP 200 after sign-in. This is a local production-build reproduction. Hosted staff sign-in was not exercised.

**Fix** — The [staff layout](../../apps/operations/src/app/%28staff%29/layout.tsx) now renders on every request. The test:operations script clears the three settings during the build. The local fixture supplies them when the server starts. All protected staff routes built dynamically, and the two-session paid-stay test passed. All 161 individual checks and 14 additional WebKit checks passed. Chromium and WebKit both confirmed that reloading the authenticated dashboard returned HTTP 200 without a redirect.

**Configured build** — All 160 standard checks and 13 extra WebKit checks passed. Register, Calendar and Requests kept the same tab position across 12 widths from 320 to 1440 px. Firefox timed out during launch again. Additional local probes covered 30 status and date-basis combinations, a refund reusing another booking's receipt, duplicate references in one write and edits to recorded amounts. The database rejected all three invalid writes. The 10,000-booking snapshot measured 13.81 MiB with weekly availability at 151 ms.

**Shared demo** — Operations v25 and guest checkout v7 remained active. Unauthenticated probes returned 401 and 403 respectively. The receipt trigger was enabled with zero unclaimed references. No hosted records or deployments changed during this run.

## Retest

| Scenario | Result |
|---|---|
| [Cancelled guest booking](refunded-after.png) | No deposit or balance demand before, during or after a manual refund. Guests see original price, receipts, refunds and net paid. Withdrawn quotes remain historical. |
| [Declined cancellation](declined-after.png) | The booking stayed confirmed. The request no longer prompted staff to review a refund or seek approval. |
| Duplicate receipts | Concurrent attempts to claim one reference across two bookings allowed one credit. Each property has one reference namespace across payments and refunds. Case and surrounding spaces are ignored. Split receipts are unsupported. A legacy-data rehearsal preserved existing duplicate records and blocked reuse. |
| Cancellation rate | One cancellation in ten arrivals showed 10%. Cancellation-date and status filters suppress the rate in the report and overview CSV. Counts remain visible. |

**160 individual checks passed locally** across unit (96), email (7), database (20), HTTP API (9), system (2) and browser (26) suites. Both production builds, Astro and Deno checks passed. Additional checks passed for WebKit (13) and static route loads (54). Firefox still timed out during graphics initialization. The 10,000-booking snapshot measured 13.81 MiB with weekly availability at 155 ms locally.

**Shared demo verification** covered migration 20261221000200 and the active receipt trigger. No existing references were missing from the registry or repeated within a property. Operations demo v25 and guest checkout v7 were active. All 52 downloaded function files matched the staged sources. Unauthenticated requests returned 401 and 403 respectively. The hosted checks created no bookings. UI and payment scenarios ran locally with simulated payments and email. The deployment covered Supabase only.

## Original findings before the fixes

This review uses the [readiness plan](../operations-readiness.md), which identifies Maya sandbox integration as the next milestone. The deferred waiting list was outside the test scope. The findings below came from additional scenarios after the standard suite passed.

### 1. Guests are shown money due after cancellation and refund

**High · Guest website · [Screenshot](cancelled.png)**

1. In the local website demo book two nights for ₱9,100, pay the ₱4,550 deposit and open the guest management link.
2. Submit a cancellation. Approve it as an admin and refresh the guest page. The booking reads “cancelled” but still shows a ₱4,550 balance.
3. Record a full ₱4,550 manual refund and refresh again. The page shows ₱0 paid, ₱4,550 additional deposit due and a ₱9,100 balance. A withdrawn proposal below it also shows amounts due.

The [guest amount display](../../apps/website/src/components/ManageBooking.tsx) subtracts net receipts from the original quote without checking booking status. A separate staff-side cancellation and refund test showed “Not applicable” for both due amounts. The corresponding reservation record showed “Closed” and empty due fields. The problem is the payment instruction displayed to guests. No extra payment was collected.

**Retest** cancellation with no refund, a partial refund and a full refund. The original price may remain in history. Clearly identify paid and refunded amounts. Show no current deposit or balance demand on closed bookings, and label withdrawn or declined quotes as historical. Confirm active bookings and pending revised quotes still show the right amounts.

### 2. A declined cancellation still asks staff to review a refund

**High · Operations · [Screenshot](declined.png)**

Submit a cancellation for a paid website booking, enter a response and decline. The queue switched to zero pending and the reservation remained confirmed. The declined request still displayed “Manual refund review · ₱11,850.00” and “Resort Admin review required”. No automatic refund occurred.

[Request cards](../../apps/operations/src/app/%28staff%29/reservations/request-queue.tsx) compare receipts with a missing proposed total treated as zero. Review prompts can also survive the decision. **Retest** declined, withdrawn and closed requests with deposits. Show actionable warnings only for applicable open decisions or genuine outstanding refunds. Verify an approved cancellation still supports manual review.

### 3. One receipt can be credited to two bookings

**High · Payment reconciliation**

Using the local reservation store, post ₱100 with reference QA-SAME-REFERENCE to SAMPLE-006. An identical retry on that booking was rejected. Post the same amount and reference on SAMPLE-008. It was accepted, and the payment-date report showed two ₱100 collections. This is a duplicate ledger credit risk. It does not demonstrate a second bank charge.

The [receipt check](../../supabase/functions/_shared/demo/workspace.ts) and [manual refund check](../../supabase/functions/operations-demo/actions.ts) operate within one reservation. **Retest** one provider event replayed sequentially and concurrently across two reservations. Enforce uniqueness at the persistence layer for each property, payment source and transaction identifier. If one transfer can cover multiple bookings, allocate a single receipt across them and cap the sum at the receipt amount. Preserve the existing privacy limits on management CSVs.

### 4. The cancellation rate can become 100% by definition

**Medium · Reports**

In a controlled month with ten arrivals and one cancellation, Arrival date gave 1 of 10 and 10%. Cancellation date returned only the cancelled row and displayed 1 of 1 and 100%. The [report](../../supabase/functions/_shared/demo/reports.ts) calculates the denominator after filtering. The cancellation count was correct.

**Retest** the same data with Cancellation date and with Status set to Cancelled. Hide the rate for prefiltered populations or calculate it from a clearly named independent booking cohort. Keep the cancellation event count and dates available.

## Original test evidence

The snapshot included uncommitted changes on top of d83d57e. Tests ran against an isolated copy without local environment files, on macOS arm64 with Node 26.15.0, Deno 2.9.9 and disposable PostgreSQL 17.12. The local adapters substitute for hosted authentication, the API transport and email delivery. No live guest records were changed.

| Area | Result |
| --- | --- |
| Operations and website production builds | Both passed. Astro checked 42 files with zero errors, warnings or hints. |
| Deno type checks | All ten Edge entry points and both test entry points passed. |
| Unit and application logic | 94 passed. Includes pricing, policy limits, staff access, exports and assignment rules. |
| Email | 7 passed. Includes scheduling, signed test events and retry handling. |
| Database | 19 individual checks passed. Includes last-unit races, stale updates, rollback, payment timing, access links and restore. Hosted cron migration excluded by the harness. |
| HTTP API | 9 individual checks passed. Includes shared inventory, guest quote acceptance, recovery after a lost response and denied writes. |
| System | 2 passed. Mobile guest booking through private requests, and staff stay across two sessions with persistence. |
| Default browser suite | 26 individual checks passed. Includes reports, request filtering, checkout, permissions, photo uploads, recovery, keyboard use, small screens and network interruption. |

**157 individual checks passed** in the standard suites, excluding seven parent groups, repeated runs and the additional probes. The standard suites did not assert the four outcomes above.

### Browser and performance follow-up

- The isolated static site scan loaded 18 built routes at Chromium widths of 320 and 1366 pixels and WebKit at 375 pixels. All 54 loads had no detected horizontal overflow, missing local resource, broken local page link, missing same-page anchor or uncaught page exception. External requests were blocked. This scan did not exercise live checkout.
- The extended Operations WebKit run initially timed out waiting for network idle. Diagnostic runs with earlier navigation logged access-control errors. A clean rerun of the original WebKit suite passed all 13 individual checks. Repeat with Safari on a physical device before release.
- Firefox did not launch, including a retry with a 60-second timeout. Playwright logged graphics initialization errors. Firefox remains unverified.
- At 10,000 synthetic reservations the staff snapshot was 13.81 MiB uncompressed. Median weekly availability took 145 ms and JSON encoding took 22 ms. A separate synthetic 10,000-row report returned 8.21 MB of JSON and 10,001 CSV lines including the header. These are local measurements. Measure delivery and rendering on slower mobile connections and consider server-side paging before scaling.

## Remaining readiness gates

1. Rehearse hosted sign-in, role revocation, recovery, scheduled delivery, real test-inbox link receipt and restore on disposable staging. Local tests used an issued access token and simulated mail. Active demo checkout and guest access are intentionally local-only.
2. In the payment sandbox verify signed outcomes, abandoned redirects, duplicates, delayed and out-of-order events, expiry during payment, manual refund reconciliation and settlement. Verify that a late success enters review without reclaiming inventory. Confirm no retry can credit a second booking.
3. Before live use, confirm the approved inventory, opening dates, pricing and cancellation rules. Separate demo fixtures and test mailboxes from live operations.

## Reproduction

Use the [local prerequisites](../qa-checklist.md#reproduce). Run npm test, npm run test:email, the Deno check from the root test:operations script, npm run test:database, npm run test:api, both production builds, npm run test:system, npm run test:browser and npm run test:performance. Run the browser suites serially. For the additional WebKit pass use UI_BROWSERS=webkit node --test tests/operations/ui.test.mjs. The regression assertions now run with these suites.
