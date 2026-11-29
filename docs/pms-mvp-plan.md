# Fedenia Cove PMS MVP

Target opening is summer 2027. Confirm the opening date and the date the resort wants to start accepting reservations. The booking website may need to go live before the property opens.

The MVP covers one property, staff-entered and website reservations, deposits and balances, check-in and checkout, room readiness, and staff-entered beverage orders. Use sample rooms, rates, and payments for the first demo. The [system map](pms-system-map.md) describes the workspaces and staff permissions.

## 1. Build the staff booking core

| Task | Done when |
| --- | --- |
| Set up the staff app, backend, and sign-in | A designated resort owner can sign in, add and deactivate staff, and assign roles. Front Desk can open the calendar. The backend rejects attempts by Front Desk to change staff roles or resort settings. |
| Set up room types, rooms, and base rates | Owner/Admin can add room types and physical rooms, set a nightly rate, and block rooms for maintenance. The calendar shows available rooms by date. |
| Manage reservations | Front Desk can create, change, and cancel a manual reservation. The backend checks availability for every night and saves the quoted price. Changes recheck availability and show any price difference. A cancellation releases inventory. |

**First demo.** Add one room, book it from the front desk, and see the booking on the calendar. Try to book that last room from a second session, then cancel the first booking and verify that it becomes available again. The calendar and the reservation backend must agree on the result.

## 2. Run a sample stay in the staff app

| Task | Done when |
| --- | --- |
| Run the front desk | Staff can assign a room, check a guest in and out, and mark the room as needing cleaning or ready. Room assignments cannot overlap. |
| Track deposits and balances | Staff can record a test deposit and see the room charges, payments, and remaining balance on the guest's bill. |
| Add the Bar/Cashier role and POS screen | Bar staff can record a drink order, take immediate payment from a guest or walk-in, or add the order to an eligible checked-in guest's bill. Each order appears only once in the amount owed. |
| Record staff activity | Staff with the appropriate access can see who changed reservations, room assignments, orders, and payments. |

**Demo with the client.** Create a booking, record a deposit, check in, charge two drinks to the room, settle the balance, and mark the room for cleaning. Run a counter sale and a cancellation as separate examples. Use the review to agree on deposit, room-charge, and cancellation rules.

## 3. Connect the website and test online payments

Guest booking can proceed in parallel with the sample stay work once the booking core is stable. Prioritize public checkout if reservations open before the resort.

| Task | Done when |
| --- | --- |
| Turn the booking scaffold into a guest flow | The guest selects dates and a room type, sees the total and booking policy, and enters their details without creating an account. Website and staff bookings use the same availability and rates. |
| Add PayMongo test checkout | The booking app holds inventory during checkout. A verified provider update records the payment once and confirms eligible bookings. An unpaid hold expires and releases the room. A late payment is flagged for staff review. |
| Accept digital payments at the POS | The cashier can display a QR Ph code tied to a specific beverage order in a test flow. Payment confirmation marks the correct order paid. |
| Complete confirmations and refunds | Guests receive a booking reference and the amount still due. Staff can see payment and refund status and reconcile it against the provider's records. |
| Connect the invoicing workflow | The resort's approved process can issue invoices for the required booking and beverage transactions. Staff can match an invoice to the underlying sale. |

## Client decisions and setup in parallel

| Owner | Input or decision | Needed for |
| --- | --- | --- |
| Resort owner | Opening and reservation launch dates, what guests can book, and minimum booking channels | Booking launch and scope |
| Resort operations | Room list, capacities, rates, beverage menu, staff roles, and room-charge permissions | Operating data and staff rehearsal |
| Resort owner and operations | Deposit amount, accepted payment methods, and cancellation, refund, and no-show rules | Booking checkout and refund flow |
| Resort owner or authorized representative | Confirm which entity sells stays and beverages, confirm PayMongo eligibility and the required payment channels, and complete live merchant verification | Live payment activation |
| Resort accountant | Confirm the resort's invoicing process, where required approvals stand, and how web bookings and beverage orders are recorded | Issuing invoices and going live |

## 4. Rehearse and launch

1. **Before reservations open.** Load the approved room list and rates. Set the earliest bookable arrival date, with a way for staff to block rooms or dates if construction slips. After merchant activation, run a live booking payment, refund, and settlement check. Publish the booking link once confirmations and invoicing work for the launch flow.
2. **Before the first guest arrives.** Rehearse with the people who will use the system. Walk through a website booking, a manual booking, a drink paid at the counter, a room charge, checkout, and a cancellation. Check staff permissions, daily payment totals, and recovery from a missed provider update. Agree on the fallback if the internet or payment service is down.
3. **At opening.** Confirm room readiness, upcoming reservations, and outstanding deposits or balances. Give staff one place to report issues and identify who can resolve a booking, payment, or invoicing problem.

Plan the rehearsal about a month before opening if staff and room data are ready. Give any earlier reservation launch its own prelaunch check.

## After opening

Guest self-service ordering, detailed beverage stock tracking, accounting automation, and travel-site integrations can follow the MVP. Bring a travel-site integration forward if the client confirms it is needed at launch.
