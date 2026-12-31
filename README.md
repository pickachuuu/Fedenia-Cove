# Fedenia Cove

An npm workspaces monorepo for the resort website and Fedenia Cove Operations.

## Structure

- `apps/website`: Astro resort website. Guests browse and book at `/accommodation/`. The `/book/` route handles checkout and payment recovery.
- `apps/operations`: Next.js staff portal for admins and employees. Reservations has a filterable booking register, Calendar shows weekly availability, and Team lets Resort Admins create staff accounts.
- `packages/shared`: shared TypeScript types and utilities. Import from `@fedenia/shared` when needed.
- `references`: original brand logo and resort theme references.
- `brand/ideas`: an offline HTML gallery of generated logo concepts, SVGs, and color variations. Open `brand/ideas/index.html` in a browser.

## Working logo

The selected Fedenia Cove logo with “Minglanilla” centered below the wordmark is provisional, pending official approval. All six palette SVGs are in `apps/website/public/brand/working-logo/`.

## Operations stack

- Next.js App Router and TypeScript for the staff app.
- HeroUI and Tailwind CSS for UI components and theme tokens. Use the [HeroUI component catalog](https://heroui.com/en/docs/react/components) for new UI requirements.
- Zustand for local workflow state and TanStack Query for backend data.
- Supabase Auth for staff sign-in, Edge Functions for business logic, and Postgres for shared reservation data and inventory transactions.

See the [PMS foundation and reservations plan](docs/booking-system-plan.md) for scope and the [MVP roadmap](docs/pms-mvp-plan.md) for build order.

## Development

Install dependencies once from the repository root:

```sh
npm install
```

Run the website at `http://localhost:4321`:

```sh
npm run dev
```

For guest booking at `/accommodation/`, copy `apps/website/.env.example` to `apps/website/.env.local`. Fill in only the Supabase URL and publishable key from the Operations project with the indicated `PUBLIC_` prefixes. Restart Astro after configuration changes. Set the same two public variables before a hosted website build. Never put the service key, a management token or a staff session in the website.

Follow the [photo rollout](docs/space-photos.md#photo-cache-rollout) before deploying `guest-availability`. Use the repository configuration and the same server-side `OPERATIONS_PROPERTY_ID` as Operations. This anonymous read-only endpoint serves published overnight and day-use rates, scheduled availability and stable photo links for the six demo types in `supabase/functions/_shared/demo/guest-catalog.ts`. Changing that list requires redeploying both `guest-photo` and `guest-availability` and rebuilding the website for the new detail paths. Existing names, rates, saved photos and availability refresh from the shared demo on page load, date changes, tab return and every five minutes while visible. The temporary Operations workspace stays separate. The 50% estimate creates no reservation, payment or hold.

### PayMongo test checkout

See the [test-mode setup and reconciliation guide](docs/paymongo-integration-plan.md#staging-setup). Use an isolated Supabase project and a dedicated test website origin. The default website build keeps provider checkout disabled. Setting `PAYMONGO_MODE` on the backend disables the local payment simulator for that project.

### Local checkout simulation

For a fully local rehearsal, run `npm run simulation:smoke` with disposable PostgreSQL or `npm run simulation:smoke -- --memory` with Node alone. The [resort simulation guide](docs/resort-simulation.md) covers the interactive guest and staff preview, 30-, 60- and 90-day scenarios, concurrency tests and reports. These commands use fictional inventory and require no hosted credentials.

For shared demo testing, configure a dedicated random `DEMO_CHECKOUT_KEY` in Supabase Edge Function secrets and in the ignored `apps/website/.env.local`. Keep it server-side and never prefix it with `PUBLIC_`. Deploy `supabase functions deploy guest-checkout` to the demo project with the same property ID. Restart `npm run dev:website` and open `http://localhost:4321/accommodation/`. The development server proxies checkout only from the same loopback origin.

Choose **Book Now** on a room, select dates and guests, and continue to trip review. At checkout, use a fictional name and phone number with an email address you control. Choose a 50% deposit or full payment. Accepting the demo terms and continuing to payment creates a guest and a ten-minute hold in shared Operations. Test a decline, retry, or release the rooms. A successful simulation records a website reservation, simulated payment and confirmation in the demo. No money moves. With `RESEND_BOOKINGS_API_KEY` configured, website confirmations, private links and guest request messages go to the email on the booking. New website bookings enter the existing pre-arrival and post-stay schedules only when confirmed, including confirmations by staff. Unpaid website holds do not enter these schedules. The standalone payment preview never reserves rooms or sends email. Refresh in the same tab to recover a pending hold or receipt. The static build excludes the local simulator.

To book for overnight guests and day visitors together, leave **Stay type** on **All**. Add an overnight rate and a day rate in either order. The first group uses the guest count in the search. The second starts at one guest. Use the **Day visit** date above the results to search a different day. Choose **View trip** to check or edit dates and guest counts for each group in the drawer. **Edit trip** returns to the drawer from guest details or review before payment, keeping contact details in memory. Each group keeps its own dates, extras and capacity. The demo holds both groups in one transaction and splits one simulated payment across two linked reservation references. Guests can use each reference independently in Manage Booking.

For an isolated day-visit preview, run `npm run dev:visits` with PostgreSQL tools and a cached Deno runtime on PATH (or set `PG_BIN` and `DENO_BIN`). Open `http://127.0.0.1:4695/accommodation/`. This uses a disposable local database, mock payments and captured mail. Amihan is day-only, Pearl and Habagat offer both modes, and the other spaces are overnight-only. Exit with Ctrl+C to discard the preview.

Run Operations at `http://localhost:4323`:

```sh
npm run dev:operations
```

Copy `apps/operations/.env.example` to `apps/operations/.env.local` and fill in the Supabase URL and publishable key. `OPERATIONS_PROPERTY_ID` identifies the Fedenia Cove property seeded by the staff access migration.

See [Spaces photos](docs/space-photos.md) for private bucket setup, deployment and image processing.

Operations uses a shared database demo in development. For a local or staging production build, set `OPERATIONS_PREVIEW_RESERVATIONS=true`. Apply the Operations migrations through `20261219000100_guest_photo.sql` and deploy the `operations-demo`, `space-media`, `activity-log` and `team-update` Edge Functions with the same `OPERATIONS_PROPERTY_ID` as the Team functions. The first authorized visit seeds the private `operations_demo` schema once per property. Room changes, bookings, payment examples and closures persist across reloads. Use fictional guest details and payment references.

### Guests and booking email tests

Apply the guest migration before deploying `operations-demo` and `team-update`, then update Operations. The migration preserves each existing booking as a separate guest profile. While creating a reservation, use **Guest → Search existing guests** to link future stays. Email and Philippine mobile matches prompt for a choice. Editing the booking contact leaves the profile unchanged, and editing a profile leaves past bookings unchanged.

Open **Guests** for reservation history and guest notes. Use **Reservations → Notes** for booking-specific information. Both views include communication history for authorized roles. Configure access in **Team → Roles & permissions**.

The shared demo generates one booking email on confirmation. Edits to a confirmed stay before checkout generate a separate test update showing changes to accommodation, guest count, dates, scheduled times, or total. Contact corrections, notes, and additional payments alone do not trigger updates. Cancelling a pending or confirmed booking creates one cancellation notice without refund or balance information. No-shows and expired holds do not trigger cancellation emails. Apply the migrations through `20261217000600_demo_email_cron.sql` before deploying this version. Without a valid booking email it records a skipped attempt. Use **Communication** to preview a test or resend after correcting the booking. Each attempt keeps its own contact and booking snapshot. Use fictional data only.

With the Edge Function secrets `RESEND_BOOKINGS_API_KEY` and `BOOKING_TEST_RECIPIENT`, Operations and the scheduler send test emails from `reservations@auth.fedeniacove.com` exclusively to the single configured test inbox. Staff with communication access can see the destination in previews and history. These staff and scheduled messages use the configured inbox even for website reservations. Temporary Operations workspaces and Operations environments missing either setting or a valid test address simulate confirmations locally. Never add the key to the browser or the Operations app.

Apply the email migrations before deploying `operations-demo` and `booking-delivery`. A test is submitted only after the booking is saved. Accepted means Resend returned an email ID. It does not verify delivery to a human inbox. For pending or unverified attempts, check the Resend logs before intentionally sending another test. A failed email does not cancel a reservation.

Resort admins can use **Settings → Email templates** to preview 14 fictional examples, send tests to the configured inbox, check the most recent result for each template and pause individual schedules. Template tests have a separate log. Payment, payment failure and refund examples are test-only.

Booking emails and previews share the same design. The gallery uses published overnight listings when available and includes two website photos for the fictional sample rooms. For a reservation, each thumbnail comes from the matching published accommodation. If a photo is unavailable, the next photo from that listing is tried. The room name and quantity remain visible even without an image. Private access emails show only the resort branding, reference and link instructions.

Deploy `booking-schedule` with the JWT configuration in `supabase/config.toml`. Store a random bearer token as both the Edge secret `BOOKING_SCHEDULE_KEY` and the Vault secret `fedenia_booking_schedule_key`. Store the Supabase project URL without a trailing slash in Vault as `fedenia_booking_url`. The scheduler runs every five minutes for new shared demo reservations only. It claims each message once per booking and rechecks the reservation and schedule before sending. Check communication history for failures before retrying. Temporary workspaces do not run background jobs.

The seven schedules default to enabled. A pending notice is eligible in the first hour. A reminder requires a hold deadline within 24 hours and an unpaid deposit after the first hour. Expiry notices are eligible for 24 hours after the deadline. Upcoming stay and arrival emails start at 9 AM Philippine time two days and one day before arrival, respectively. Thank-you and feedback emails start one hour and one day after actual checkout.

For delivery tracking, deploy `booking-delivery` with the JWT setting in `supabase/config.toml`. Register `https://<project-ref>.supabase.co/functions/v1/booking-delivery` in Resend for `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.failed`, and `email.suppressed`. Save its signing secret in Supabase as `RESEND_BOOKING_WEBHOOK_SECRET`. The endpoint rejects unsigned requests and ignores unrelated email. Only new messages tagged with a matching booking attempt and provider ID can receive delivery updates. Delivered means the recipient’s mail server accepted the message. It does not indicate inbox placement or opening.

### Staff activity

Open **Profile → My activity** for personal history. Resort Admins can open **Activity log** in the sidebar and grant other roles broader access under **Team → Roles & permissions**. Operations, financial and security history have separate grants. These grants control the log only. Viewing individual reservations still requires reservation access.

In the reservation demo, **Activity log → Global** combines booking histories across the property for roles with both `reservations.view` and `activity.view_operations`. It shows recorded booking milestones by source and reference. Website entries are examples. Loading a sample record does not count as a booking. Guest contacts, payment events and staff identities stay out of this feed.

The log combines existing Team audits, shared demo changes and successful Operations password sign-ins. Detailed booking and space events begin with the activity migration and updated functions. Older entries can lack a target or field changes. Temporary workspace actions stay separate and disappear when the workspace is discarded.

Run `node --test supabase/functions/operations-demo/*.test.mjs` to check booking commands and event summaries. In a test project, verify that another employee’s events are hidden until the matching permission is granted and that **My activity** always stays personal.

### Staff access setup

1. Review the target Supabase schema and migration history, then apply the staff access migration in a local or staging project first.
2. In the hosted project, enable password-based email authentication and disable public signup and anonymous sign-in. The local Supabase config already disables both signup paths.
3. Create or invite the resort’s designated admin using Supabase Auth. Verify the user has confirmed their email and set a password. Copy their Auth user ID from the trusted dashboard.
4. Grant the first admin an active membership through the trusted SQL editor. Replace `<confirmed-auth-user-id>` with that account’s UUID.

```sql
insert into public.staff_memberships (user_id, property_id, role, is_active)
values (
  '<confirmed-auth-user-id>',
  '2bed3d85-16d0-4f2c-a05f-ac03f094f493',
  'resort_admin',
  true
);
```

After bootstrapping the first admin, apply the Operations Team, staff account, and staff role migrations, then serve `team-list` and `team-update`. Set `OPERATIONS_PROPERTY_ID` to the same value in the Edge Function environment and in Operations. For local development, pass an env file containing that setting to `supabase functions serve --env-file <path>`. For a hosted project, configure it as an Edge Function secret before deploying the functions.

Use **Team → Invite staff** to create a staff account directly with the staff member’s confirmed work email and chosen password. The account can sign in once it is created. For recovery, configure Supabase Auth SMTP and use `supabase/templates/staff-recovery.html` as the recovery email template with the one-time code. Staff can request a code from **Forgot password** and enter it alongside a new password. The recovery action checks active property membership before changing the password and requires a fresh sign-in.

Use **Team → Invite staff → Roles & permissions** to add a role, change the pages and actions available to a role, or assign a role to a staff member. Permission changes apply to everyone assigned to that role. Resort Admin has fixed permissions.

## Build and preview

```sh
npm run build
npm run preview
```

Use `npm run build:website` or `npm run build:operations` to build an individual app.
The website builds to root `dist/` for the existing hosting configuration.

Set `env=prod` in the website environment before building to close new bookings during construction. Vercel production deployments also close automatically. This omits all `/book` pages, disables Book Now even with an external destination, replaces Check Availability with disabled Coming soon buttons and disables the local checkout proxy. The homepage and accommodation pages show six bundled room concepts without querying availability. Manage Booking remains available. Restart Astro or rebuild and redeploy after changes.

Outside production, homepage booking links default to `/book`, a preview with shared demo availability and prices. Set `PUBLIC_BOOKING_URL` to override the destination. The hosted preview does not reserve inventory or take payments.

For the future guest API, send Manila arrival and departure dates and party size to a public availability Edge Function. Return only published accommodation IDs, names, occupancy, available quantities and rates in PHP centavos. A quote request adds accommodation IDs and quantities. Recheck availability and compute line totals, deposit and balance on the server using the same rules as Operations. Resolve the property server-side and keep staff credentials, reservation records and workspace snapshots private. Neither request places a hold.

Set `PUBLIC_EXCLUSIVE_USE_URL` to the resort's inquiry form, messaging link, or `mailto:` link to enable **Request exclusive use** on the homepage.
