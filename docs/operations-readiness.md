# Operations readiness review · 20 December 2026

**Next milestone: Maya sandbox integration.** The current build supports staff rehearsals and simulated checkout. The [development proxy](../apps/website/demo-checkout.mjs) accepts simulated payment outcomes. The [staff handler](../supabase/functions/operations-demo/index.ts) seeds fictional records on first use. Keep both paths isolated from live inventory.

## Changes to stage together

1. Apply the [deadline migration](../supabase/migrations/20261220000100_demo_hold_deadline.sql) to a disposable staging property. It rechecks pending holds against database wall time after taking the property lock. A rejected save returns the existing conflict response before sending any confirmation.
2. Redeploy Operations and the operations-demo function. Staff edits now preserve the website checkout deadline. Review any existing pending website reservations with missing deadlines individually. This patch leaves historical records unchanged.
3. Rehearse a one-room hold. Edit the party size in Operations, wait ten minutes and attempt payment. Expect an expired hold, no new receipt or confirmation, and one available unit. Repeat before expiry with simultaneous staff and simulated website payments. Expect one deposit, one confirmation and one booking. Check the balance after reload.

### Publishing accommodation

In Operations, a Resort Admin with Spaces access can open **Spaces → Add space** or edit an existing space. In Details, complete Website listing, turn on **Publish on website**, and save after reviewing the day-use or overnight rate. A short description is required to publish. Enter one amenity per line. Website type defaults to the space category. Each photo caption follows the photo when reordered.

New spaces start private. Facilities and spaces without a day-use or overnight rate stay off the guest site. Cottage is a day-use category. Existing overnight cottage rates are ignored. Enter a day-use price and hours in Spaces before publishing. Hourly and fixed-duration rentals remain staff-only.

### Day visits

Configure a published day rate and its opening and closing times on each eligible space. A day reservation occupies a physical unit for the full advertised window, followed by its configured cleaning time. Check both neighboring nights before offering day use on a bedroom or villa. At the package start, online sales for that session close. Check availability in Operations for walk-ins.

Expected arrival is optional and uses Manila time. Staff can edit it in Reservations. Guests with a private Manage Booking session may change or clear it before the visit starts. It never changes availability, charges or departure. Existing shorter reservations retain their agreed times and price. A move to a different date or space requires quoting the published package again and reviewing the new hours.

### Existing overnight cottages

Before rollout, use the read-only [relocation preview](../scripts/preview-cottage-relocations.sql) for the property. Once enabled, **Reservations → Register → Needs relocation** shows affected stays until resolved. Contact the guest and agree on a suitable sleeping space and any price change before using the existing reservation editor. Check the revised price, payments and assignments before saving. The rollout does not rewrite bookings or rates.

Turning off publication removes a space from new searches and quotes while preserving its inventory and existing reservations. Original demo spaces retain their links and start with editable sample copy. New listings use a shared detail route with a stable room parameter. Refresh the guest pages to see edits without a rebuild.

Apply the [photo visibility migration](../supabase/migrations/20261221000300_demo_website_photos.sql) and deploy guest-photo, guest-availability, guest-checkout and operations-demo with the new frontends. Verify an unpublished draft, a published listing, a rename and removal in staging. Use the website's public Supabase URL and publishable key for the frontend build.

### Rates and policies demo

Deploy `operations-demo`, `guest-availability` and `guest-checkout` together with both apps. The existing JSON records carry the new fields. Use the shared staging demo to check website quotes. A temporary Operations workspace keeps its changes local to staff.

Start with a 50% deposit, 48-hour cancellation cutoff, 0–365 days of advance booking and a 30-night maximum. No adjustments are enabled by default. Specific dates override inclusive seasons, then recurring weekdays. Test a stay across a price boundary, change the policy after checkout starts, and verify the active hold retains the original terms. An unheld quote needs review if its policy version changes. A late cancellation needs a Resort Admin and refunds stay manual.

### Guest requests, extras and reports

Apply [demo guest access](../supabase/migrations/20261221000100_demo_guest_access.sql) before deploying the updated Operations, guest availability and checkout functions. The migration adds service-only access records. Guest requests, their history, catalog options, adjustments and redeemed promotions use the existing versioned demo records. Older bookings keep their saved totals and missing policies require admin cancellation review.

- Use the shared demo and run the website locally with `DEMO_CHECKOUT_KEY` matching the checkout function. Set `DEMO_WEBSITE_ORIGIN` on both checkout and Operations to the local Astro origin, defaulting to `http://localhost:4321`. Configure `RESEND_BOOKINGS_API_KEY`. Website confirmations, private links and guest request emails go to the booking address. Use an inbox you control. Operations and scheduled test emails still use `BOOKING_TEST_RECIPIENT`. Access links grant booking access to whoever receives them. Use fictional reservations only.
- Under Resort settings, save included guests and the extra-person fee. Use Extras for add-ons and Promotions to set up discounts. Existing spaces default to full capacity included, with no extra charge.
- **Activities** is a separate admin screen. The shared demo includes Sky Bike at ₱500 per ride with a four-ride limit per booking. Existing edits and disabled rides are preserved. The empty development workspace starts blank. Only staff can add activities. Website checkout and Manage Booking still offer regular add-ons and promo codes. There is no time-slot or equipment inventory.
- Apply the [activity photo migration](../supabase/migrations/20261221000400_demo_activity_photos.sql) before deploying the updated `operations-demo` and Operations app. Activity photos use the existing private resort-media bucket and `space-media` function. In Activities → Edit → Details, upload one photo, save and reload. Check the framed preview, replace it, then remove it. These photos are for staff only.
- Create a reservation and enter two rides under **Spaces → Activities**. Review the ₱1,000 line, record the deposit, then edit Spaces and remove one ride. The balance should fall by ₱500 with no new deposit due. Check overpayments before recording any refund. Deploy Operations and the shared demo functions together so they accept per-ride billing and store item snapshots.
- On the local website, book a published room and use Manage Booking with the reference and booking email. The lookup always shows the same response. Check the booking email for a single-use 15-minute link. Sessions last 30 minutes. Lookup is limited to three attempts per reference and 100 per property per 15 minutes.
- In Manage Booking, add another room of the same type, add a different type, remove one room, and swap rooms. Try moving, extending or shortening the stay, changing the guest count and adding or removing extras in one edit. Verify room availability, capacity, updated totals and room assignments. Removing the last room requires choosing a replacement or requesting cancellation.
- **Confirm changes** applies the whole edit after rechecking the quote. The paid amount must cover both deposits without exceeding either total. A lower price alone does not require a refund. An excess payment, changed terms, lost promotion, day visit price change or guest message sends the edit to staff. Room and date changes also need review for locked assignments, scheduled activities, visit type changes or when either arrival falls inside the saved cancellation window. This window is a demo assumption pending a separate rescheduling policy. Cancellations remain requests.
- Apply the [change payment deadline migration](../supabase/migrations/20261226000100_demo_change_deadline.sql) before rolling out the shared demo. Update guest-availability, guest-checkout, operations-demo and both apps together. Pause writes during rollout so older clients cannot ignore active holds. Keep checkout in demo mode.
- **Continue to payment** rechecks availability and reserves the revised assignments for up to ten minutes while preserving the original stay. Confirm the additional deposit equals the revised deposit less payments already credited. Test decline, refresh, cancellation, a competing reservation and retry. A staff-reviewed change with money due enters **Awaiting payment**. It holds nothing until the guest returns to Manage Booking and starts payment. If the price or original booking changed, withdraw and request a fresh quote.
- In Operations, extend an occupied stay. **Hold extension** reserves the extra time for ten minutes. In Reservations → Requests, record a unique verified receipt for the increase after crediting any overpayment, or release the hold. Verify the original departure stays unchanged until confirmation. Never collect a second payment when a receipt is uncertain.
- For initial checkout, expire or cancel an unpaid hold, sell the last room to another guest and replay the first checkout’s simulated success. The first guest sees **Payment under review** with their reference and an instruction to avoid paying again. In **Reservations → Requests → Checkout payments**, verify the amount and simulated receipt. A combined stay and visit uses one review for both references. Check that no confirmation email or credit was generated and that repeat results cannot reopen a resolved review.
- A late simulated payment creates **Payment review** without adding a booking credit or reclaiming inventory. A Resort Admin reconciles the receipt separately, then records the outcome for the guest. Closing a review does not transfer funds. Real payments still require a provider integration with authenticated events, durable retries and settlement reconciliation.
- Open Reports as an admin. The date interval is inclusive, up to 366 days in Manila. Booking trends omit older records without a creation timestamp. Room revenue uses saved room charges before extras and discounts. Entire resort totals appear once and stay unallocated by space. Historical capacity uses today's inventory and the recorded closures. CSV exports omit contact details, notes, payment references and credentials.
- Run `npm run test:system` with port 4695 available in addition to the Operations fixture ports. The website test uses an isolated Astro server, mock mail credentials and a disposable database. It exercises link redemption without sending a real email.

## Outstanding work before live operations

The sandbox integration can proceed alongside these items.

| Area | Current behavior | Acceptance check |
| --- | --- | --- |
| Refunds and corrections | Cancellation retains deposits and tells staff to handle refunds separately. Shortening a paid stay can leave an excess payment. | Link each adjustment to its receipt. Require admin approval for refunds, prevent amounts above the refundable balance and retain actor, reason, status and history. Test partial refunds and duplicate submissions. |
| Payment reconciliation | [Receipts](../supabase/functions/_shared/demo/workspace.ts) are checked for duplicates within a booking only. | Define unique references per payment source. Compare daily collections, corrections and refunds with actual receipts. Route unmatched amounts and late payments to a named reviewer. |
| Inventory and terms | Admins manage percentage adjustments, deposit, cancellation and booking limits in Resort settings → Rates & policies. New demo bookings preserve their terms and itemized charges. Entire resort quotes remain manual. Older records retain their recorded totals without reconstructed terms. | Approve inventory, opening date, nightly rate overrides, deposit, cancellation and no-show terms. Verify a subsequent policy or rate change preserves each booking's agreed terms. Decide how to handle backdated edits and unpaid staff bookings without deadlines. |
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
