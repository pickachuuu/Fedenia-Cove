# Local reservation simulation

Use this toolkit to reproduce booking problems against 20 fictional accommodation types with 50 physical units. The names, guest contacts, rates and room assignments are test data. The galleries reuse the six existing sets of resort photos. All fixtures run locally. They require no hosted credentials and accept no target database URL.

## Results from 31 December 2026

All three scenarios passed the inventory and financial checks after reading the records back from PostgreSQL. There were 3,656 website attempts and 2,551 staff attempts.

| Scenario | Virtual dates | Attempts | Initially confirmed | Unavailable | Expired holds | Overnight occupancy |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 30 days | 22 Dec 2027 – 20 Jan 2028 | 792 | 474 | 297 | 21 | 47.4% |
| 60 days | 15 Jan – 14 Mar 2028 | 2,055 | 1,151 | 856 | 48 | 51.6% |
| 90 days | 2 Dec 2027 – 29 Feb 2028 | 3,360 | 1,827 | 1,453 | 80 | 53.6% |
| Total | Three independent runs | 6,207 | 3,452 | 2,606 | 149 | |

Each attempt has one outcome. Initial confirmations include 350 later cancellations and 133 no-shows. The runs included 346 repeat payment requests, 103 extensions and 26 maintenance or out-of-service blocks. Every morning starts with two requests for the same single room. Other attempts can also require a particular room type, multiple units or several consecutive nights. This creates deliberate shortages even when rooms elsewhere are free. Use these numbers for regression testing only.

The separate HTTP race sent six website and six staff requests for the last available room on each of ten dates. Each date produced one winner, one guest and one saved reservation. In the mobile browser check, a guest selected Pearl Garden Room · Terrace for two nights from the accommodation catalog. The test checked the dates, total, physical type and single deposit in the database, then opened the matching reference and payment status in Operations.

## Replay the three runs

Run from the repository root. On this checkout, the simulation commands can use the cached local tools described below.

```sh
npm run simulation:30days
npm run simulation:60days -- --start=2028-01-15 --seed=6045 --demand=30
npm run simulation:90days -- --start=2027-12-02 --seed=9001 --demand=32
npm run simulation:audit
```

Open `.simulation/output/90days-report.html` for the long run. The 30- and 60-day reports use the same naming pattern. Each links to its own daily JSON and evidence, including the event journal, expected contracts and saved records. Running the same duration again replaces that duration's archive. The latest run also writes `report.html`, `report.json` and `evidence.json`. Keep the catalog in place so its relative photo links work. All outputs are ignored by git.

For a custom scenario, run `npm run simulation -- --days=14 --start=2028-02-24 --demand=30 --seed=123`. The defaults are 30 days from 2027-12-22, 22 requests per weekday and seed 42. Use 1–90 days, a date in 2000–2099, demand of 2–60 and an unsigned 32-bit seed. Fridays and Saturdays multiply demand by 1.5. December 24, 25, 31 and January 1 double it. The seed repeats the business scenario. Internal identifiers can vary.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run simulation:seed` | Validate local photo variants and write the fictional inventory to `catalog.html` and `catalog.json`. |
| `npm run simulation:test` | Check reproducibility and deliberately corrupt example records to verify the audit catches errors. |
| `npm run simulation:smoke` | Fetch availability and thumbnails from the local guest API, then run seven days with database checkpoints. |
| `npm run simulation:stress` | Race the two channels and test stale saves, receipt conflicts, rollback, expiry and restoration. |
| `npm run simulation:payments` | Exercise test checkout, signed callbacks, duplicates, failed writes, late charges and refund handling with a local provider. |
| `npm run simulation:failures` | Exercise interrupted saves, delivery retries, permissions, maintenance, monitoring and backups. |
| `npm run simulation:browser` | Run the mobile-to-staff checkout against the expanded catalog. Build Operations first. |
| `npm run simulation:audit` | Recheck the latest saved evidence and regenerate its reports without creating bookings. |
| `npm run simulation:reset` | Delete the toolkit's named reports, evidence, catalog and suite logs, retaining the local runtimes. |

Stress, payments, failures and browser runs save separate transcripts in `.simulation/output/`. A failed check exits with a nonzero status. For a failure during simulation, use the reported seed, date and attempt with the original options. For a discrepancy in a completed run, search its evidence by booking reference.

## Interactive guest and staff preview

```sh
SUPABASE_URL= SUPABASE_PUBLISHABLE_KEY= OPERATIONS_PROPERTY_ID= npm run build:operations
npm run simulation:preview -- --staff
```

Open [Accommodation](http://127.0.0.1:4795/accommodation/) and [Operations](https://127.0.0.1:4672/login) in separate tabs. The local staff fixture uses a temporary self-signed certificate and accepts `staff@example.test` with `mock-only-test-password`. Use fictional guest details and the simulated payment button. The terminal prints the local captured-mail URL. Omit `--staff` for a guest-only preview without the Operations build.

The preview starts fresh on the current Manila date. Both tabs share the same temporary database. Press Ctrl+C to stop it and discard its data. Stop the preview before browser tests because the fixtures share ports. The preview does not import the virtual history.

## Setup on another checkout

Follow the [local QA prerequisites](qa-checklist.md#reproduce) for Node 26, npm, PostgreSQL 17, OpenSSL, Deno 2 and Playwright. Use a non-root account with local Unix sockets, shared memory and loopback available. After installing dependencies, cache the Edge imports and install Chromium for the simulation browser check.

```sh
deno check --no-lock --config tests/database/deno.json tests/database/edge-flow.ts tests/system/server.ts
npx playwright install chromium
```

Set `PG_BIN` to the directory containing `initdb` and `pg_ctl` and `DENO_BIN` to the Deno executable if needed. The simulation scripts also recognize `.simulation/runtime/postgres/bin` and `.simulation/runtime/deno` in this checkout. The HTTP fixture uses cached Deno imports and restricts network access to loopback. The default website port is 4795. The staff preview uses 4670–4672.

With only the Node dependencies, use `npm run simulation:smoke -- --memory` or append `--memory` to a custom scenario. This skips PostgreSQL and the API smoke check.

## What the checks establish

The long simulations advance a virtual Manila clock through the actual guest checkout and staff reservation functions. They batch changes into PostgreSQL once per day. An independent calculation checks availability on each request, including cleaning time and closure conflicts. The final audit compares guest details, dates, occupancy, capacity, room assignments, rates, promotions, extras, receipts, refunds and confirmations with the expected records and Operations reports. JSON amounts use centavos. Reports display pesos.

The fixture takes a 50% deposit or full payment, collects any balance at departure, refunds cancellations and retains no-show payments. Future stays can remain unpaid in part at the end of the run. Confirmed booking value excludes cancelled stays and no-shows, so retained payments can push net receipts above that value. Occupancy counts overnight use only.

The browser and contention suites exercise real HTTP requests separately. The long runs measure correctness across simulated days and provide no throughput estimate. Hosted payment settlement, external mail delivery, deployed workers and production recovery still need the [release checks](booking-audit-2026-12-31.md) before accepting real bookings.
