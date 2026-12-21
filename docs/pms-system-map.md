# Fedenia Cove Property Management System

Phase 1 is staff reservations for one property. Guest self-service comes later on the existing resort website. Additional PMS modules can follow client approval. The [reservations plan](booking-system-plan.md) defines the current release scope.

The **property management system (PMS)** is where staff run the property day to day. It manages reservations, room inventory, rates, assignments, check-in, checkout, room status, and guest balances. The **booking engine** is the guest-facing flow for checking availability and booking directly. If Fedenia Cove sells rooms through online travel agencies, a **channel manager** can sync those reservations, rates, and availability. [Oracle Hospitality on hotel PMS](https://www.oracle.com/hospitality/what-is-hotel-pms/) · [SiteMinder on booking and distribution](https://www.siteminder.com/r/hotel-reservation-system/)

## System map

```mermaid
flowchart LR
    staff["Resort admins and employees"] --> dashboard["Operations staff portal"]
    dashboard <-->|Staff reservations, extras, rates and availability| api["Supabase Edge Functions"]
    api <--> db[("Property, staff access, inventory, rates, extras and reservations")]
    guest["Guest"] --> website["Resort website"]
    website -.->|Later website booking| api
    website -.->|Later hosted checkout| provider["Payment provider"]
    api -.->|Create checkout or request refund| provider
    provider -.->|Send payment or refund status| api
    api -.->|Send website booking confirmation| guest
    channel["Channel manager, if needed"] -.->|Import reservations| api
    api -.->|Sync rates and availability| channel
```

The PMS is the shared record for availability, rates, and reservations. Staff record verified offline deposits in Operations. Website booking will use the same inventory rules and add verified payment updates from the resort’s selected payment partner.

## Reservation flow across phases

```mermaid
flowchart TD
    online["Later: guest clicks Book Now on the resort website"] -.-> search["Enter dates and guest count"]
    manual["Staff takes a phone, message or walk-in booking"] --> search
    search --> available{"Available for every night?"}
    available -->|No| alternatives["Offer other dates or room types"]
    alternatives --> search
    available -->|Yes| rooms["Select rooms or villas"]
    rooms --> extras["Choose optional activities and add-ons or skip"]
    extras --> quote["Review itemized total, deposit and policy"]
    quote --> details["Enter guest details"]
    details -->|Staff booking| offline["Verify and record offline deposit under resort policy"]
    offline --> confirmed["Confirm reservation and issue booking reference"]
    details -.->|Later website booking| verify["Hold inventory and collect deposit through hosted checkout"]
    verify --> result{"Required amount verified before hold expires?"}
    result -->|Yes| confirmed
    result -->|Retry while hold is active| verify
    result -->|Unpaid at expiry| release["Expire hold and return inventory to sale"]
    confirmed -.-> arrival["Future PMS: assign a room and check guest in"]
    confirmed --> cancellation["Cancel under property policy, release inventory and handle any refund"]
    arrival --> departure["Settle remaining balance and check guest out"]
    departure --> cleaning["Mark room as needing cleaning"]
    cleaning --> ready["Mark room ready after cleaning"]
```

- **Inventory.** Sell inventory by accommodation type. Check availability across every occupied night and reserve all requested units in a single operation. Pending and confirmed reservations, cleaning and unit closures reduce availability. Both Operations workspaces use the [same assignment rules](physical-units.md). Add checkout holds with website booking.
- **Extras and pricing.** Both channels request the same server quote. Room charges and optional extras share one reservation reference. Apply authorized discounts before calculating the deposit. Only publish extras that can be fulfilled without a schedule or capacity check.
- **Payments.** Record the quoted total and the amount due to confirm. For online payments, use verified updates from the provider. Keep reservation status and payment status separate so a deposit can confirm a stay with a balance still due. Apply repeated provider updates once. If payment succeeds after the hold expires, flag the payment for review or refund without automatically restoring the expired reservation.
- **Booking changes.** For date or room-type changes, recheck inventory and show any price or balance difference before saving. Show the revised balance when staff edit extras and preserve prior payments. Record refunds against the original payment and track their status.

## Future PMS module — Beverage orders and room charges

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

## Later website booking — Merchant onboarding and invoicing

- **Merchant account.** Use the resort operator's registered legal name, authorized representative, and bank account for settlement. Confirm the legal entity and request its BIR Certificate of Registration (Form 2303), TIN, and applicable business registration documents. Sole proprietorships use DTI business-name registration. Corporations and partnerships use SEC registration. [DTI business registration](https://ecommerce.dti.gov.ph/faqs/) · [BIR NewBizReg](https://web-services.bir.gov.ph/newbizreg/)
- **Payment partner.** The resort will select a Philippine payment partner for hosted checkout. Use a test adapter until the selected partner provides sandbox access.
- **Xendit Philippines.** Its current corporate and partnership checklists include BIR Form 2303, SEC registration, and supporting entity and representative documents. Xendit currently lists sole proprietors and individuals as eligible through sub-accounts only. Confirm the available onboarding route before choosing Xendit. [Xendit merchant checklist](https://help.xendit.co/hc/en-us/articles/11103239008793-PH-What-are-the-legal-documents-required-to-register-to-Xendit-for-Philippine-Merchants) · [Xendit entity eligibility](https://docs.xendit.co/docs/philippines-business-documents)
- **PayPal Philippines.** Its Business account page asks for a business registration number and business bank details. The resort should follow the verification requests shown in its account. If the menu includes alcohol, PayPal requires prior approval to accept payment for those sales. [PayPal Business account](https://www.paypal.com/ph/business/open-business-account) · [PayPal Acceptable Use Policy](https://www.paypal.com/ph/legalhub/paypal/acceptableuse-full)
- **BIR invoicing.** A payment confirmation records that money was collected. A BIR sales invoice is issued through the resort's applicable invoicing process. For the first release, plan to reuse the resort's existing compliant invoicing process if it covers both stays and beverage sales. Have the resort's accountant confirm the required invoicing workflow for web bookings and the POS, whether electronic invoicing applies, and what approval is needed before the PMS issues invoices itself. [BIR invoicing guidance](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Digest.pdf) · [BIR electronic invoicing guidance](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf)

## Proposed monorepo layout

| Path | Responsibility |
| --- | --- |
| `apps/operations` | Build first. One Next.js staff portal for Resort Admins and Reservations Staff. Future PMS modules can be added here. |
| `apps/website` | Existing Astro resort site. Add guest self-service booking in a later phase under a route such as `/book`. |
| `supabase/` | Planned home for versioned Edge Functions and migrations. Use one Supabase backend for staff reservations and later website bookings. |
| `packages/shared` | Existing workspace for shared types and utilities. Extract UI primitives, components, and hooks when both apps need them. |

Both booking channels use the same reservation logic and inventory.

## Staff roles

| Role | What they can do |
| --- | --- |
| Resort Admin | Manage staff access, accommodation types, rates, inventory, activities, add-ons, discount approvals, booking policies, and refund approvals. Can also perform Reservations Staff actions. |
| Reservations Staff | View the calendar, create manual bookings, edit reservation extras, update guest contact details, cancel reservations within policy, and record verified offline deposits. |

Everyone signs in through the same Operations portal with an individual Supabase Auth account. The UI shows screens and actions based on the user’s permissions. Edge Functions independently check the caller’s active property membership and permissions, and record who made changes. Additional roles can be added as PMS modules are approved.

## First release

The [MVP roadmap](pms-mvp-plan.md) starts with one manual reservation in Operations and the inventory checks to support it. Staff then verify itemized quotes with optional extras before recording payments. The next phase adds guest self-service to the website.

## Decisions to confirm with the client

| Question | What it changes |
| --- | --- |
| Can guests book a room type, a specific unit, the whole property, or a day-use stay? | Determines the inventory and calendar model. |
| What is the official name and price of the ride provisionally called “Sky Bike”? Does it require time slots or equipment limits? | Determines whether the ride can be offered as a simple extra or needs scheduling and capacity controls first. |
| What deposit percentage, offline payment methods, and cancellation terms should the resort use? | Defines what staff verify in Phase 1 and the terms shown in later website checkout. |
| Where do bookings come from today, and which channels must work on day one? | Determines how existing reservations are brought in, how staff enter bookings, and whether a channel manager is needed at launch. |
| What are the rules for cancellations, date changes, refunds, and no-shows? | Determines when inventory returns to sale and how payments are adjusted. |
| Does the same legal entity sell the stays and beverages, and how does it issue invoices today? | Determines merchant onboarding, payment settlement, and whether the existing invoicing setup can serve both flows. |
| Who enters beverage orders and who may charge them to a room? | Determines whether the first release needs staff entry, guest self-service, or both, and how it authorizes room charges. |
| Which other sales or workflows belong in scope? | Clarifies whether to include events, stock tracking, or accounting exports. |

For the Phase 1 review, walk through a manual booking with an optional activity, a verified deposit, a change to the extras and a cancellation. Review counter sales and room charges if the client approves the related modules.
