# Fedenia Cove PMS rollout

Build the Reservations module for one property in `apps/operations` first. The [reservations plan](booking-system-plan.md) defines the architecture and data model. Summer 2027 is the working opening target. Confirm when the resort wants staff to begin taking reservations and when it wants to open self-service booking on the website.

## 1. Build Operations and staff reservations

| Task | Done when |
| --- | --- |
| Establish the migration baseline | The existing Supabase schema and migration history are understood. New migrations and local or staging sample data can be replayed. |
| Set up one staff portal | Resort Admins and Reservations Staff sign in through the same Operations app. The resort designates the first admin, who can invite or deactivate staff. The backend denies admin actions for Reservations Staff. |
| Configure bookable accommodation | A Resort Admin can manage accommodation types, nightly sellable quantities, rates, and blocked dates. Use sample data until the resort approves actual inventory and rates. |
| Manage reservations | Staff can create manual bookings, review the calendar, update contact details, and cancel reservations. Staff actions identify the person who made the change. |
| Set up activities and add-ons | Admins can create, price, publish and retire optional extras. Staff can select quantities on new and existing reservations. A stay works with no extras. |
| Verify pricing before payments | Staff can review room charges, extras, authorized discounts, total, deposit and balance. Catalog edits preserve agreed prices. Run the [pricing checks](booking-system-plan.md#build-order-and-acceptance-checks). |
| Record payments and refunds | Staff can record verified offline deposits. Edits after payment update the balance and preserve payment history. Resort Admins approve refunds. |

**First demo.** Configure one sample accommodation type with a nightly rate and one available unit. Make a manual reservation and see it on the calendar. Verify a second session cannot reserve the last unit for the same night. Cancel the first reservation and verify the backend returns the unit to availability.

**Second demo.** Use one sample activity called “Sky Bike” in local or staging data only. Confirm the actual attraction, pricing unit, rate and any capacity or scheduling requirements with the resort before offering it. Keep the production catalog of extras empty until approved.

Before staff use live data, confirm room quantities and rates, the earliest bookable arrival date, and cancellation, payment, and refund rules. Rehearse a manual booking, verified deposit, and cancellation. Check staff permissions and make sure staff know who handles exceptions.

## 2. Add guest self-service booking to the resort website

After the staff workflow is stable, add the booking flow to the existing Astro website. The Book Now link leads to that flow. Guests can select multiple rooms or villas for the same dates, optionally add published extras, review the same itemized quote and terms as staff, and book without a guest account. Website and staff bookings draw from the same inventory.

Add a hosted checkout integration after the resort selects its Philippine payment partner. Use a configurable deposit percentage, with 50% in the demo and the balance due on arrival. Before going live, verify hold expiry, duplicate and late payment events, confirmation delivery, refunds, and settlement. Confirm the resort’s approved invoicing workflow with its accountant.

## 3. Expand the PMS when approved

The Operations demo includes [named units and assignments](physical-units.md) with one check-in and checkout per booking. Future modules include housekeeping, guest folios and POS. Each module builds on the existing property, staff memberships, reservation records, and booked units. Evaluate channel management and travel-site integrations when the resort confirms it needs those booking channels.
