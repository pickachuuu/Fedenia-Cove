# Fedenia Cove

An npm workspaces monorepo for the resort website and Fedenia Cove Operations.

## Structure

- `apps/website`: Astro resort website. Guest self-service booking will be added here later.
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

Run Operations at `http://localhost:4323`:

```sh
npm run dev:operations
```

Copy `apps/operations/.env.example` to `apps/operations/.env.local` and fill in the Supabase URL and publishable key. `OPERATIONS_PROPERTY_ID` identifies the Fedenia Cove property seeded by the staff access migration.

Operations uses a shared database demo in development. For a local or staging production build, set `OPERATIONS_PREVIEW_RESERVATIONS=true`. Apply the Operations migrations through `20261217000100_demo_guests.sql` and deploy the `operations-demo`, `activity-log` and `team-update` Edge Functions with the same `OPERATIONS_PROPERTY_ID` as the Team functions. The first authorized visit seeds the private `operations_demo` schema once per property. Room changes, bookings, payment examples and closures persist across reloads. Use fictional guest details and payment references.

### Guests and simulated confirmations

Apply the guest migration before deploying `operations-demo` and `team-update`, then update Operations. The migration preserves each existing booking as a separate guest profile. While creating a reservation, use **Guest → Search existing guests** to link future stays. Email and Philippine mobile matches prompt for a choice. Editing the booking contact leaves the profile unchanged, and editing a profile leaves past bookings unchanged.

Open **Guests** for reservation history and guest notes. Use **Reservations → Notes** for booking-specific information. Both views include communication history for authorized roles. Configure access in **Team → Roles & permissions**.

The demo records one simulated confirmation when a booking first becomes confirmed. Without a valid booking email it records a skipped attempt. After correcting the booking email, preview and simulate a confirmation from **Communication**. Resends use the current booking contact and preserve earlier previews. No email provider is called.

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

Before online reservations open, the homepage booking buttons open a Coming soon dialog. With JavaScript disabled, Booking information shows an inline message in the closing section. Set `PUBLIC_BOOKING_URL` to the booking page on the resort website once that flow is ready.

Set `PUBLIC_EXCLUSIVE_USE_URL` to the resort's inquiry form, messaging link, or `mailto:` link to enable **Request exclusive use** on the homepage.
