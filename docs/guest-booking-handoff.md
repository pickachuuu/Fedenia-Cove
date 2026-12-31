# Fedenia Cove — Guest booking handoff

**18 December 2026 · Philippines · PHP · Asia/Manila**

The last discussion was whether to start Maya Sandbox or the guest booking interface. **The recommendation was to build the website flow first, with simulated payments.** The client has yet to approve a payment provider or final deposit policy. No guest booking or Maya integration work was started in that discussion.

## Starting point

- The source workspace was on `main` at `20b4d89b3de497beee6e6b908d36fa6a3cb33bc8`, aligned with its local `origin/main` tracking reference. Check the destination branch for newer changes.
- Read `AGENTS.md`, `docs/booking-system-plan.md`, `docs/pms-mvp-plan.md` and `docs/pms-system-map.md` before changing booking code. These plans supersede older proposals.
- `apps/website` is the existing Astro resort site. In `src/pages/index.astro`, Book Now uses `PUBLIC_BOOKING_URL` or a coming-soon fallback. There is no guest booking route yet.
- `apps/operations` is the Next.js staff portal. The shared Supabase demo supports reservations, inventory, rates, guest management, manual deposits, balances, booking communications and activity history. Website examples are fictional. Payment and refund email previews do not indicate a connected processor.
- Review `supabase/functions/_shared/demo/preview-data.ts`, `workspace.ts` in that directory and `supabase/functions/operations-demo/` for existing behavior. The demo is staff-authorized. Design a guest-safe API that shares inventory and pricing rules without exposing staff credentials, private records or the full workspace.
- The last local `npm test` run passed 60/60. That run did not exercise a live payment processor. See `docs/qa-checklist.md` and `docs/qa-reservations.md` for separate browser, database and concurrency checks.

## Suggested first branch

Start with a mobile-friendly booking page under `apps/website`. The suggested route is `/book`. Match the public site's visual style and preserve intentionally configured external booking links. Use clearly marked sample data until guest endpoints exist.

1. Select arrival, departure and party size.
2. Browse available accommodation with capacity, rates and quantities. Allow multiple rooms or villas for the same dates.
3. Show a running quote with the stay total, deposit due now and outstanding balance. Handle invalid dates, insufficient inventory and no results.
4. Verify the first slice on desktop and mobile. Leave live payments, real guest data and shared database changes out of this UI work.

Next, connect server-calculated availability and pricing, collect guest details without requiring an account, and show terms before checkout. Use a configurable **50% demo deposit** with the balance due on arrival. For a ₱10,000 stay, show ₱5,000 due now and ₱5,000 remaining. Confirm production rates, cancellation rules, refund rules and first bookable dates with the resort.

## Payment workflow for a later branch

- Use a simulated payment provider first. Staff and website bookings must compete for the same inventory. Recheck the quote and place a time-limited hold atomically. Existing whole-resort hold logic does not establish that ordinary website bookings have this protection.
- Keep payment and booking statuses separate. Verify provider status, amount, currency and booking reference on the server. A browser redirect alone cannot confirm payment.
- Apply repeated payment notifications once. Release expired holds once. Flag late successes for review or refund without automatically restoring inventory. Test competing bookings for the last room, retries, cancellations and duplicate confirmation emails.
- Show the booking in Operations, record its source and activity, and send a single confirmation. Keep the guest's full payment credit separate from merchant fees.
- POS, card readers, guest folios and broader PMS work are future phases. Online deposits require no terminal.

## Maya Business research

Maya is the preferred candidate for evaluation. HitPay is the alternative. PayMongo was set aside at the user's request. **Do not promise Maya advance deposits to the client yet.** Maya [markets hospitality bookings](https://www.maya.ph/business/hospitality), while section 3 of its [merchant terms](https://www.maya.ph/business/terms-conditions) lists advance hotel and resort reservation payments as restricted. Obtain written terms explicitly permitting the resort's intended deposit amount and booking lead time before committing.

| Item | What to know |
| --- | --- |
| Account ownership | The resort should own the account and settlement destination. Its secretary can prepare paperwork. The authorized representative handles verification and access. A PayPal-style developer invitation was never confirmed. |
| Testing | [Shared sandbox credentials](https://developers.maya.ph/reference/sandbox-credentials-and-cards) support initial API trials without a merchant login. For a private [Maya Manager sandbox dashboard](https://developers.maya.ph/reference/getting-started-in-maya-checkout-maya-manager-1), request access through business.signup@maya.ph. No request was sent. |
| Integration | [Hosted Checkout](https://developers.maya.ph/reference/accept-one-time-payment-using-maya-checkout) sessions last one hour. Coordinate room expiry separately. Follow [webhook verification](https://developers.maya.ph/reference/webhook-security) and keep secret keys server-side. |
| Cost | [Published starting rates](https://www.maya.ph/business/checkout) were 1% for QR Ph or Maya, 2% for GCash and 3.5% + ₱10 for Visa/Mastercard. A ₱5,000 deposit costs ₱50, ₱100 or ₱185 respectively before other deductions. Recheck before quoting. |
| Merchant terms | The resort should budget for processing fees separately from development fees. Standard terms restrict payment-specific surcharges. Section 18 allows Maya to require security worth 10% of projected monthly processing volume following assessment. |
| Open items | Request a written quote covering VAT, setup and recurring fees, minimums, security, settlement timing, dispute costs and whether processing fees are returned. [Refund handling](https://developers.maya.ph/reference/managing-voids-and-refunds-in-maya-checkout) varies by channel, including manual GCash and QR Ph refunds. |

## Working preferences

Keep explanations short, use focused tables for comparisons, and build one requested slice at a time. The last discussion was planning only.
