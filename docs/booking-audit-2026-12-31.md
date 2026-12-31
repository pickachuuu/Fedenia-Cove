# Booking audit · 31 December 2026

**Operations — GO for staff rehearsal, NO-GO for live reservations.** The local staff workflow passed with fictional guests. The workspace still uses demo records, sample references and test delivery. A real property needs an approved starting inventory and an opening balance for existing commitments.

**Website — NO-GO for accepting money.** The production build omits the new-booking route. The PayMongo integration accepts test credentials only. All provider calls and email deliveries in these tests went to local stand-ins. A green run does not establish merchant approval, real settlement or hosted delivery.

## Findings fixed in this working tree

| Priority | How to reproduce on the earlier code | Verified result |
| --- | --- | --- |
| P0 · Wrong room price | Confirm four ₱5,000 nights, change the nightly rate to ₱8,000, then add a guest at ₱200 per night. The bill jumped to ₱32,800. | The revised total is ₱20,800. The original 50% policy sets a ₱10,400 deposit target. Existing receipts remain intact. Occupancy limits still apply. |
| P0 · Lost refund update | Send signed flat processing and successful updates for a single refund in the same second without an event ID. Both used the same fallback key. | A ₱500 refund reduces a ₱2,500 credit to ₱2,000 exactly once, even after repeated and older updates. |
| P0 · Check-in after departure | Check in a missed stay at noon checkout or during the next assignment on the same unit. | New check-in stops at the scheduled end. A guest already in-house can still check out late. |
| P1 · Wrong checkout on retry | Reuse a hold token with a different room at the same price, changed quantities, hours, rate, guest, terms or extras. | A mismatched retry is refused. Equivalent retries recover the original checkout. |
| P1 · Hold past cutoff | Start a combined checkout 30 seconds before the visit starts, or an overnight checkout one minute before the arrival day ends. | Both linked records use the earliest of the applicable Manila cutoffs and ten minutes. At the deadline the hold expires. |
| P1 · Earlier provider expiry | Expire the hosted session while both associated holds are still valid, then run reconciliation without reopening the guest tab. | Both unmodified holds expire together. The rooms can be resold. A later payment enters review with no credit or confirmation. |
| P1 · Missing cancellation terms | Have a non-admin cancel a historical reservation with no saved policy directly from Operations. | Staff are refused. An admin can approve the cancellation and retry it without a second save. Guest requests and direct actions follow the same rule. |
| P1 · Unrecoverable redirect | Deny browser storage at checkout. The original flow could create a session that the returning guest could not recover. | Checkout stops before a paid hold. Restoring storage and losing the first status response still produces one session and one credit. |
| P2 · Currency label | Review a non-PHP payment mismatch. The guest message treated every amount as pesos. | The hosted review message omits the unverified amount. Staff see the payment currency on the charge and refund. The API test verifies that foreign currency is never credited. |

These changes apply to new operations. They do not rewrite historical bills, retry old refunds, migrate production data or issue transfers. If earlier test data is kept, compare prior guest-count edits, unresolved refunds and expired holds with their original records.

## Test evidence

**263 checks passed across the latest local runs.** The full pipeline passed, then the final unit count includes the separately rerun pricing matrix. Both builds, Deno checks, Operations type checking and the performance smoke test passed. No hosted services were exercised.

| Suite | Passed |
| --- | ---: |
| Unit and booking rules | 133 |
| Email and scheduling | 7 |
| Disposable PostgreSQL | 26 |
| API and reconciliation | 25 |
| Full booking journeys | 11 |
| Operations and recovery browser tests | 61 |

- One [pricing regression](../supabase/functions/operations-demo/pricing.test.mjs) exercises 640 combinations of arrival date, stay length, adjustment, deposit percentage and room quantity. The staff quote, website preview and saved hold all matched an independent centavo calculation. The dates include leap day, month end and year end.
- [Hosted payment tests](../tests/system/payments.test.mjs) raced two checkouts for one free unit. One got a payable session and the other got a conflict. A forced database failure on confirmation enqueue rolled back both linked credits and left the event recoverable. Replaying it produced one payment, two allocations and one confirmation per reference.
- An additional 20 local races submitted one desk receipt and two signed callbacks for the same provider charge, varying the desk delay from 0 to 36 ms. The desk won 11 times and the provider won 9. Each booking ended with one deposit and one confirmation. Every competing provider charge was flagged for review.
- [Browser recovery tests](../tests/system/payment-browser.test.mjs) exercised a mobile Chromium guest and desktop WebKit guest, with intercepted payment pages, unavailable storage, a failed return lookup, delayed verification, reload and the staff Payments tab. Other browser tests cover the full simulated guest change flow and two independent desk sessions.
- Reproduce the automated checks using the [local prerequisites](qa-checklist.md#reproduce), then run `UI_BROWSERS=chromium,webkit npm run test:operations`. The rollback test intentionally logs a deferred payment job. Build the closed website separately with `VERCEL_ENV=production PUBLIC_PAYMONGO_MODE= npm run build:website`. The production build here generated 16 pages, no `/book/` route and a disabled homepage booking link.

## Capability assessment

| Area | Status | What the evidence covers |
| --- | --- | --- |
| Staff reservations | Working locally | Create, calendar, contact correction, guest matching, private notes, changes, cancellations, no-shows, check-in, checkout and receipt history. |
| Availability | Working locally | Named units across all nights, maintenance, cleaning, whole-property exclusion, day visits, mixed bookings, capacity races and stale writes. |
| Pricing and collection | Working locally | Per-night rates, promotions, guest fees, extras, deposit and balance, duplicate receipts, overpayments, admin-recorded offline refunds and filtered reports. |
| Front desk and recovery | Working locally | Two staff sessions, permission revocation, activity history, interrupted saves, maintenance, private daily list and cold-copy restoration. |
| Guest booking | Partial | Search, terms, mixed stays, test payments and private lookup work locally. The hosted test flow is read-only after purchase. Automated changes and cancellation requests were exercised in the simulator. Staff handle exceptions. |
| Payment operations | Partial | Signed fixtures, delayed and duplicate events, allocation, refund verification, retry, manual settlement comparison and late payment review. Admins initiate provider refunds outside Operations. Offline refunds reference the booking and refund receipt. Per-original-receipt allocation remains a gap for mixed offline tenders. |
| Guest communication | Requires external verification | Local tests capture confirmation, change, cancellation and scheduled messages. Verify real delivery, bounces, private links, sender identity and retry handling on staging. |
| Other workflows | Missing or deferred | Guest special requests at initial checkout, capacity-limited activity scheduling, in-stay room transfers, housekeeping, POS and external channel synchronization. Keep constrained activities unpublished. Confirm a manual process before selling through any additional channel. |

## Release order

1. **Before staff take real reservations**, remove sample seeding and references from the live workflow. Approve units, occupancy, published prices, first arrival date, payment methods, deposit, cancellation, late arrival, no-show and refund rules. Decide how long unpaid desk holds may tie up rooms and who can approve backdated corrections.
2. **Rehearse on a separate staging property** with the deployed migrations and both staff roles. Import test commitments, compare availability night by night, prove revocation and recovery, restore a backup, and reconcile receipts, cancellations and refunds against the desk ledger. Assign a person to review exceptions each shift. Confirm the invoicing process with the resort.
3. **Before online sales**, follow the [hosted acceptance guide](paymongo-integration-plan.md). For every enabled method verify the hosted redirect, signed callback, missed callback recovery, expiry, refund and dashboard settlement. Test a combined charge and a late success. Verify the scheduled worker and recipient delivery with a controlled mailbox. Obtain approval for the intended deposit and lead time.
4. **Before opening access**, confirm guest support for changes and cancellations, production mail routing, independent monitoring and rollback. Monitor unresolved charges, event backlog, unpaid holds and failed messages. Pause new sales if reconciliation fails and keep status, callbacks and recovery workers running.

P2 follow-up includes measuring real browser and network performance with growing history. The local synthetic 10,000-booking staff payload was about 14.5 MiB uncompressed. The smoke test measures local computation and serialization only. Use the [manual checks](manual-test-guide.md) and [continuity runbook](continuity-runbook.md) for on-site validation.
