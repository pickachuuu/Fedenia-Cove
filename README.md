# Fedenia Cove

An npm workspaces monorepo for the resort website and its booking system.

## Structure

- `apps/website`: Astro resort website and landing page.
- `apps/booking`: separate Astro app for the future booking system, currently blank.
- `packages/shared`: shared TypeScript types and utilities. Import from `@fedenia/shared` in either app.
- `references`: original brand logo and resort theme references.
- `brand/ideas`: an offline HTML gallery of generated logo concepts, SVGs, and color variations. Open `brand/ideas/index.html` in a browser.

## Working logo

The selected Fedenia Cove logo with “Minglanilla” centered below the wordmark is provisional, pending official approval. All six palette SVGs are in `apps/website/public/brand/working-logo/`.

## Development

Install dependencies once from the repository root:

```sh
npm install
```

Run the website at `http://localhost:4321`:

```sh
npm run dev
```

Run the booking app in a second terminal at `http://localhost:4322`:

```sh
npm run dev:booking
```

## Build and preview

```sh
npm run build
npm run preview
npm run preview:booking
```

Use `npm run build:website` or `npm run build:booking` to build an individual app.
The website builds to root `dist/` for the existing hosting configuration; the booking app builds to `apps/booking/dist/` and requires its own deployment when ready.

The booking app is a scaffold. Booking forms, availability, authentication, payments, and backend storage have not been implemented yet.
Before reservations open, the homepage booking buttons open a Coming soon dialog. With JavaScript disabled, Booking information shows an inline message in the closing section. Set `PUBLIC_BOOKING_URL` when the live reservation page is ready to enable the booking links.
