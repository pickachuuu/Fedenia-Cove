# Fedenia Cove Property Management System

Draft for client review. The proposed first release assumes one property, direct website and staff-entered bookings, and staff-entered beverage orders. Confirm what guests can reserve, what confirms a booking, and which legal entity sells the stays and beverages.

The **property management system (PMS)** is where staff run the property day to day. It manages reservations, room inventory, rates, assignments, check-in, checkout, room status, and guest balances. The **booking engine** is the guest-facing flow for checking availability and booking directly. If Fedenia Cove sells rooms through online travel agencies, a **channel manager** can sync those reservations, rates, and availability. [Oracle Hospitality on hotel PMS](https://www.oracle.com/hospitality/what-is-hotel-pms/) · [SiteMinder on booking and distribution](https://www.siteminder.com/r/hotel-reservation-system/)

## System map

```mermaid
flowchart LR
    guest["Guest"] --> website["Resort website"]
    website -->|Book Now| booking["Direct booking app"]
    staff["Resort staff"] --> dashboard["Staff dashboard"]
    booking <-->|Availability, quotes and reservations| api["PMS backend"]
    dashboard <-->|Reservations, rooms, orders and balances| api
    api <--> db[("Inventory, rates, reservations, orders and guest balances")]
    booking -->|Hosted checkout| provider["Payment provider"]
    api -->|Create checkout or request refund| provider
    provider -->|Send payment or refund status| api
    api <-->|Sales details and invoice reference| invoicing["Resort's invoicing system"]
    api -->|Send booking confirmation or updates| guest
    channel["Channel manager, if needed"] -.->|Import reservations| api
    api -.->|Sync rates and availability| channel
```

The PMS is the shared record for room availability, confirmed reservations, beverage orders, and guest balances. The resort's payment provider collects online payments and reports their status. Staff record approved offline payments, such as cash or verified bank transfers, against the relevant booking or order. A staff-entered booking uses the same availability rules as a website booking.

## Reservation and stay flow

```mermaid
flowchart TD
    online["Guest clicks Book Now"] --> search["Enter dates and guest count"]
    manual["Staff takes a phone, message or walk-in booking"] --> search
    search --> available{"Available for every night?"}
    available -->|No| alternatives["Offer other dates or room types"]
    alternatives --> search
    available -->|Yes| quote["Select room type and review total and policy"]
    quote --> details["Enter guest details and hold inventory"]
    details --> payment{"Payment required to confirm?"}
    payment -->|No| confirmed["Confirm reservation and send booking reference"]
    payment -->|Yes| verify["Collect online payment or verify offline payment"]
    verify --> result{"Required amount verified before hold expires?"}
    result -->|Yes| confirmed
    result -->|Retry while hold is active| verify
    result -->|Unpaid at expiry| release["Expire hold and return inventory to sale"]
    confirmed --> arrival["Assign a specific room and check guest in"]
    confirmed --> cancellation["Cancel under property policy, release inventory and handle any refund"]
    arrival --> departure["Settle remaining balance and check guest out"]
    departure --> cleaning["Mark room as needing cleaning"]
    cleaning --> ready["Mark room ready after cleaning"]
```

- **Inventory.** This draft assumes guests book a room type and staff assign a specific room before or at check-in. Check availability across every night and reserve it in a single operation, so two bookings cannot claim the last room. Active holds, confirmed reservations, and maintenance blocks reduce available inventory. Cleaning status controls whether a room is ready for check-in.
- **Payments.** Record the quoted total and the amount due to confirm. For online payments, use verified updates from the provider. Keep reservation status and payment status separate so a deposit can confirm a stay with a balance still due. Apply repeated provider updates once. If payment succeeds after the hold expires, flag the payment for review or refund without automatically restoring the expired reservation.
- **Booking changes.** For date or room-type changes, recheck inventory and show any price or balance difference before saving. Record refunds against the original payment and track their status.

## Beverage orders and room charges

```mermaid
flowchart TD
    order["Staff enters beverage order in the POS"] --> method{"How will the customer pay?"}
    method -->|Pay now| payment["Record cash or verify digital payment"]
    payment --> paid["Close order as paid"]
    method -->|Charge to room| stay["Verify checked-in stay and permission to post charges"]
    stay --> folio["Add order once to the guest's room bill"]
    folio --> checkout["Collect outstanding balance at checkout"]
```

This flow assumes the resort sells both the stay and the beverage order. A walk-in can pay an order without a room booking. A guest who pays for drinks immediately has no open room charge for that order. For a room charge, keep the original order and link it to the guest's bill so checkout collects the balance once. Follow the resort's invoicing process for each sale at the required time, including orders paid later.

## Merchant onboarding and invoicing

- **Merchant account.** Use the resort operator's registered legal name, authorized representative, and bank account for settlement. Confirm the legal entity and request its BIR Certificate of Registration (Form 2303), TIN, and applicable business registration documents. Sole proprietorships use DTI business-name registration. Corporations and partnerships use SEC registration. [DTI business registration](https://ecommerce.dti.gov.ph/faqs/) · [BIR NewBizReg](https://web-services.bir.gov.ph/newbizreg/)
- **PayMongo Philippines is the preferred provider for the MVP.** Plan to use hosted checkout for booking deposits and a QR Ph code tied to each pay-now beverage order. Before live payments, confirm that PayMongo can activate the required channels for the resort's entity and sales. [PayMongo Hosted Checkout](https://docs.paymongo.com/docs/payment-channels-hosted-checkout) · [PayMongo QR Ph](https://docs.paymongo.com/docs/payment-acceptance-qr-ph)
- **Xendit Philippines.** Its current corporate and partnership checklists include BIR Form 2303, SEC registration, and supporting entity and representative documents. Xendit currently lists sole proprietors and individuals as eligible through sub-accounts only. Confirm the available onboarding route before choosing Xendit. [Xendit merchant checklist](https://help.xendit.co/hc/en-us/articles/11103239008793-PH-What-are-the-legal-documents-required-to-register-to-Xendit-for-Philippine-Merchants) · [Xendit entity eligibility](https://docs.xendit.co/docs/philippines-business-documents)
- **PayPal Philippines.** Its Business account page asks for a business registration number and business bank details. The resort should follow the verification requests shown in its account. If the menu includes alcohol, PayPal requires prior approval to accept payment for those sales. [PayPal Business account](https://www.paypal.com/ph/business/open-business-account) · [PayPal Acceptable Use Policy](https://www.paypal.com/ph/legalhub/paypal/acceptableuse-full)
- **BIR invoicing.** A payment confirmation records that money was collected. A BIR sales invoice is issued through the resort's applicable invoicing process. For the first release, plan to reuse the resort's existing compliant invoicing process if it covers both stays and beverage sales. Have the resort's accountant confirm the required invoicing workflow for web bookings and the POS, whether electronic invoicing applies, and what approval is needed before the PMS issues invoices itself. [BIR invoicing guidance](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Digest.pdf) · [BIR electronic invoicing guidance](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf)

## Proposed monorepo layout

| Path | Responsibility |
| --- | --- |
| `apps/website` | Existing public site for resort information and the “Book Now” link. Any live rates shown to guests should come from the same source as checkout. |
| `apps/booking` | Existing scaffold for guests to search dates and room types, book, pay a deposit if required, and receive confirmation. Guests can book without creating an account. |
| `apps/pms` | Proposed internal staff app. The front desk uses the calendar and guest bills. The Owner/Admin manages staff and resort settings here. Bar staff use a POS screen in the same app. |
| `apps/api` | Proposed shared backend and sole place that applies availability, pricing, reservation, role, order, and payment rules. It connects to the shared data store and receives provider webhooks. |
| `packages/shared` | Existing workspace for types and request validation shared by the apps. Keep secrets and authorization logic in the backend. |

Both guest and staff bookings call the same reservation logic so they draw from the same inventory. The first version can use one data store for the resort.

## Staff roles

| Role | What they can do |
| --- | --- |
| Owner/Admin | Invite and deactivate staff, assign roles, configure room types, rates, and policies, access reports, and approve refunds or policy exceptions. |
| Front Desk | View the calendar and the guest details needed for a stay. Create, change, or cancel reservations within policy, assign rooms, check guests in and out, and record payments. |
| Bar/Cashier | Enter beverage orders, collect counter payments, and post authorized charges to an active stay. Show only the stay details needed to match the guest and room. |

Start with Owner/Admin and Front Desk for the reservation core. Add Bar/Cashier when the POS screen is ready. If housekeeping staff need their own login, give them a role limited to room readiness. Each person signs in with an individual staff account. A station such as Bar or Front Desk records where a sale happened. The backend checks permissions for each staff action and records who made reservation, billing, or configuration changes.

## First release

The [MVP backlog](pms-mvp-plan.md) starts with a complete stay in the staff app, then adds direct booking and online payments. It includes the client decisions and launch checks for the summer 2027 target.

## Decisions to confirm with the client

| Question | What it changes |
| --- | --- |
| Can guests book a room type, a specific unit, the whole property, or a day-use or event package? | Determines the inventory and calendar model. |
| Are bookings confirmed instantly, approved by staff, or confirmed after a deposit? Which payment methods are accepted? | Determines when inventory is held, when it expires, and which steps staff handle. |
| Where do bookings come from today, and which channels must work on day one? | Determines how existing reservations are brought in, how staff enter bookings, and whether a channel manager is needed at launch. |
| What are the rules for cancellations, date changes, refunds, and no-shows? | Determines when inventory returns to sale and how payments are adjusted. |
| Does the same legal entity sell the stays and beverages, and how does it issue invoices today? | Determines merchant onboarding, payment settlement, and whether the existing invoicing setup can serve both flows. |
| Who enters beverage orders and who may charge them to a room? | Determines whether the first release needs staff entry, guest self-service, or both, and how it authorizes room charges. |
| Which other sales or workflows belong in scope? | Clarifies whether to include events, stock tracking, or accounting exports. |

For the review, ask the client to walk through a booking with a deposit, a drink paid at the counter, a drink charged to a room, and a cancellation with money already collected.
