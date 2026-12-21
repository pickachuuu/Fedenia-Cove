# Fedenia Cove PMS foundation and reservations

Reservations is the first PMS module. Phase 1 gives staff a way to manage availability, rates, manual bookings, and verified offline deposits for one property. Guest self-service booking comes later on the resort website. Operations demonstrates [physical room assignment](physical-units.md) and booking-level check-in and checkout. Housekeeping, guest folios and POS remain future modules.

## Application boundaries

| Component | Responsibility |
| --- | --- |
| `apps/operations` | Build first. One staff portal for Resort Admins and Reservations Staff. Use Next.js App Router, TypeScript, Zustand, TanStack Query, Supabase, and HeroUI. |
| `apps/website` | Existing Astro resort website. Add guest booking directly to this app in a later phase, under a route such as `/book`. |
| Supabase | Shared Auth, Edge Functions, Postgres, and migration history. Guest and staff requests use the same reservation, pricing, and inventory rules. |

Keep the existing npm workspaces monorepo with two apps. Keep UI primitives, components, and hooks local to their first consumer and extract them when both apps need them. Share API types where useful.

## Phase 1 — Staff reservations

Give authorized staff a reservation list and calendar, plus tools to enter manual bookings, record verified offline deposits, update guest contact details, cancel reservations, and track refunds. Give admins control over accommodation types, nightly capacity, rates, blocked dates, and booking policies. Use sample accommodation and rates in development while the resort confirms what it will sell.

### Activities, add-ons and pricing before payments

Resort Admins manage a property catalog of optional extras. Authorized reservations staff can add, change or remove extras when creating or editing a stay. Keep the room-only path available even when the catalog is empty. Extras belong to the reservation and never create a room assignment or consume a room night.

Start with simple quantities. Only offer extras the resort can fulfill without checking a time slot or limited equipment. Defer scheduling, capacity management and standalone activity bookings. Keep any ride that needs those checks unpublished until they are supported.

- **Quote.** Edge Functions validate the property, item availability and positive whole quantities. Calculate prices on the server using agreed room rates and catalog prices for new extras. Apply authorized discounts once and reject discounts that exceed the subtotal. Show the breakdown before saving.
- **Total.** Sum the nightly charges from booked units and the extra line totals (quantity × agreed unit price), then subtract discounts. Calculate the initial deposit on that net total under the booking policy. Payments use the reservation total and amount due regardless of item type.
- **Changes.** Show the revised balance before saving. Save the changes, totals and staff audit record together. Preserve agreed prices on existing lines, verified payments and refunds. After confirmation, apply changes to the remaining balance without reopening the deposit. Balance equals revised total minus verified payments plus completed refunds. Flag a negative balance for admin review and never issue an automatic refund for an edit.

## Later phase — Guest booking on the resort website

Guests search by dates and party size, choose one or more rooms or villas for the same dates, optionally select published extras, review the itemized quote and cancellation terms, enter contact details, and pay through hosted checkout. They receive a booking reference and confirmation email without creating an account.

Use a configurable deposit percentage, with 50% in the demo and the balance due on arrival. The resort approves the production percentage. Use a test payment adapter until the Philippine payment partner is selected and its sandbox is available. [La Luz booking terms](https://laluzbeachresortph.com/terms) · [Bacau Bay booking policy](https://bacaubay.com/faqs/)

## Data model

Plan for the 20 distinct accommodation types reported by the client, including cottages, full guest rooms, and smaller rooms for couples. Confirm the names, unit counts, occupancy limits, and rates before configuring live inventory.

| Area | What to store |
| --- | --- |
| Property and catalog | One property, configurable accommodation types, occupancy limits, publication status, and earliest bookable arrival. Keep the production catalog empty until the resort approves it. |
| Staff access | Supabase Auth account linked to a property membership with a role and active status. Record who changed reservations, rates, inventory, or staff access. |
| Inventory and rates | Sellable quantity and nightly price per accommodation type and stay date. Staff can close dates or reduce capacity without dropping below active commitments. |
| Reservations | One booking reference, lead guest, source, and shared stay dates, with **one line per booked unit**. Store the selected type and occupancy on each line. Keep the agreed nightly prices, total, deposit due, and policy version with the reservation so later edits to rates or terms don’t change existing bookings. |
| Activities and add-ons | Property, name, category, pricing unit (such as per rider or per booking), unit price and publication status. Retire items without losing booking history. |
| Reservation extras and discounts | Snapshot each extra’s catalog reference, name, pricing unit, quantity, unit price and line total. Store any discount amount, reason and authorizing staff member separately. Keep room charges on the existing booked units. |
| Payments | Record verified offline deposits and refunds in Phase 1. Add online payment attempts and provider event IDs with website checkout. Track reservation and payment status separately so a confirmed booking can still have a balance due. |

Use `Asia/Manila` calendar dates for stays, exclude checkout day from occupied nights, and store PHP in integer centavos. Keep a stable line for each booked unit. Assign one physical unit to each line over the full stay and protect cleaning time before the next booking. [Oracle OPERA room-type and multi-room reservation model](https://docs.oracle.com/en/industries/hospitality/opera-cloud/26.3/oprnc/c_feature_summary.htm)

## Staff access

The resort designates the first Resort Admin during setup. Everyone uses the same sign-in portal with their own account. Both roles use the same Reservations screens. Admins also manage property settings, invite staff, change staff access, and approve refunds. The UI shows actions according to permissions. Staff Edge Functions independently check the caller’s current property membership and permission on every staff action. [Supabase user invitations](https://supabase.com/docs/guides/auth/users) · [Securing Supabase Edge Functions](https://supabase.com/docs/guides/functions/auth)

Support self-service password recovery for invited admins and employees. Supabase Auth handles the reset flow. Use Resend for recovery email delivery when authentication is connected. Resort Admins can help staff who lose access to their account email.

For staff onboarding, set the Supabase Auth Site URL to the Operations portal origin without a trailing slash. Install the [staff invite template](../supabase/templates/staff-invite.html) as the hosted **Invite user** email template and configure the Auth SMTP sender. Deploy the onboarding migration and Operations page before enabling the updated `team-update` function. The invited employee chooses their full name and password before the invitation becomes an active membership.

## Edge Functions and database responsibilities

- **Operations** uses Zustand for local workflow state where needed and TanStack Query for data from Edge Functions.
- **Supabase Edge Functions** own input validation, quoting, and staff reservation workflows. Add public availability, quotes, checkout, payment verification, and confirmation delivery with website booking. Limit guest status access to the reservation identified by a separate, unguessable token. Keep booking tables and payment credentials off the public client. [Supabase Edge Functions](https://supabase.com/docs/guides/functions)
- **Postgres** owns the transaction that secures inventory. Lock the affected type-and-date rows, recheck price and capacity, and reserve every requested unit together or reject the whole booking. Staff bookings, capacity edits, and future website bookings follow the same inventory rules. During online checkout, a verified payment confirms an active hold once. Expired holds stop counting against availability, and payments received after expiry go to staff review. [Supabase database functions](https://supabase.com/docs/guides/database/functions) · [PostgreSQL row-level locking](https://www.postgresql.org/docs/current/explicit-locking.html)

## Build order and acceptance checks

1. **Establish the migration baseline.** Inspect the existing Supabase schema and history. Commit ordered migrations for property and staff access, then catalog, inventory, reservations, extras, discounts, and offline payment records as those slices are built. Keep sample data in local or staging seeds. Verify migrations from a clean database and against the staging baseline. [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
2. **Prove the staff workflow first.** Use one sample accommodation type, one rate, and one available unit. Create a manual reservation, see it on the staff calendar, verify a concurrent attempt cannot take the last unit, and cancel to release capacity. Then test mixed-type stays, a sold-out night in a longer stay, back-to-back reservations, and backend denial of admin actions for Reservations Staff.
3. **Verify itemized pricing before payments.** In the demo, a ₱5,000 stay plus two ₱500 rides less a ₱200 discount totals ₱5,800 with a 50% deposit of ₱2,900. Changing the catalog rate must leave the agreed quote intact. Reject unauthorized discounts and extras from another property.
4. **Test offline payments and edits.** Record the ₱2,900 deposit. Remove one ride and verify a ₱5,300 total and ₱2,400 balance. Add a ₱300 extra and verify a ₱2,700 balance with the same deposit record. Test an overpayment after removing an extra from a fully paid stay.
5. **Add website booking later.** Use the same reservation backend. Add checkout holds and provider event handling with that slice. Test duplicate requests and webhooks, late payments, refunds, and confirmation retries. Open online sales after the resort approves accommodation, rates, dates, and policies and the payment partner passes end-to-end testing.
