# Fedenia Cove

An npm workspaces monorepo for the resort website and Fedenia Cove Operations.

## Structure

- `apps/website`: Astro resort website. Guest self-service booking will be added here later.
- `apps/operations`: Next.js staff portal for admins and employees. Reservations has a filterable booking register. Dashboard is a widget layout, and Calendar and Team are blank while those screens are rebuilt.
- `apps/booking`: earlier Next.js scaffold retained in the workspace.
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

The booking register displays sample reservations in development. For a local or staging production build, set `OPERATIONS_PREVIEW_RESERVATIONS=true` in its runtime environment to see the same sample data.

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

After bootstrapping the first admin, apply the Operations Team migration and serve `team-list` and `team-update`. Set `OPERATIONS_PROPERTY_ID` to the same value in the Edge Function environment and in Operations. For local development, pass an env file containing that setting to `supabase functions serve --env-file <path>`. For a hosted project, configure it as an Edge Function secret before deploying the functions.

The Team Edge Functions manage staff access and store unsent invitations. The password reset page is a preview until recovery email delivery is connected.

Run the earlier booking scaffold in a second terminal at `http://localhost:4322`:

```sh
npm run dev:booking
```

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `apps/booking/.env.local` using `apps/booking/.env.example` as a template. The starter page runs without these settings. Server-side Supabase calls require them.

## Build and preview

```sh
npm run build
npm run preview
npm run preview:booking
```

Use `npm run build:website`, `npm run build:operations`, or `npm run build:booking` to build an individual app.
The website builds to root `dist/` for the existing hosting configuration. The earlier booking scaffold builds to `apps/booking/.next/` and runs on a Next.js server.

The earlier booking scaffold shows a reservations placeholder. Before online reservations open, the homepage booking buttons open a Coming soon dialog. With JavaScript disabled, Booking information shows an inline message in the closing section. Set `PUBLIC_BOOKING_URL` to the booking page on the resort website once that flow is ready.

Set `PUBLIC_EXCLUSIVE_USE_URL` to the resort's inquiry form, messaging link, or `mailto:` link to enable **Request exclusive use** on the homepage.
