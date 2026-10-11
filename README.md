# Fedenia Cove

An npm workspaces monorepo for the resort website and its booking system.

## Structure

- `apps/website`: Astro resort website, currently blank.
- `apps/booking`: separate Astro app for the future booking system, currently blank.
- `packages/shared`: shared TypeScript types and utilities. Import from `@fedenia/shared` in either app.
- `references`: original brand logo and resort theme references.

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
