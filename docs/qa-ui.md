# Operations browser checklist

Build Operations once before starting. Use OpenSSL and Node 26 from the repository root. Keep ports 4670 through 4672 free and avoid rebuilding while this suite runs.

```sh
npm run build:operations
npx playwright install chromium firefox webkit
UI_BROWSERS=chromium,webkit node --test tests/operations/ui.test.mjs
```

Omit UI_BROWSERS for Chromium alone. Add Firefox with UI_BROWSERS=firefox on hosts where the browser launches. The fixture generates an ephemeral HTTPS certificate for secure session cookies. The fixture starts the production Next build and a loopback Supabase substitute with fictional demo data. The actual UI, server actions, reservation commands and permission projection run locally. Auth, persistence, team, activity, template settings and external delivery use test doubles. Reload checks persistence within the test server process.

## Automated scenarios

Chromium and WebKit each passed nine scenarios. Firefox was blocked at process startup by a macOS sandbox permission error.

- [x] Signed-out guest directory access redirects to sign-in. A test admin can enter the dashboard.
- [x] Dashboard, Reservations, Calendar, Guests, Spaces, Settings, Team and Activity routes load. The document fits 320, 375, 768 and 1440 px widths. Calendar resolves to the reservation calendar.
- [x] Enter opens a reservation dialog. Tab stays inside. Escape dismisses. A nonempty draft can be retained and discarded without a save.
- [x] Create an overnight booking at desktop and phone widths. Check total, deposit, pending status, guest linkage and internal note. Reload and locate the guest using search.
- [x] Pause a reminder and immediately click Preview email at 375 × 812. Check the designated mailbox, iframe heading and one mock send.
- [x] Reservations Staff cannot view Team or email settings. Calendar-only staff cannot see guest contact details or create reservations.
- [x] No uncaught page errors.

## Remaining manual and staging checks

- [ ] Check the schedule switch and preview on physical touch devices. Chromium and WebKit pointer checks passed.
- [ ] Verify sticky headers, horizontal table scrolling, focus return, screen reader announcements and text zoom on actual iOS and Android devices. No document overflow alone cannot verify these.
- [ ] Verify against an isolated hosted property with actual permission changes, sign-out and revocation, two different sessions racing on one unit, stale editors and network loss during a save.

## Chromium stay lifecycle

Run `node --test tests/operations/stay.test.mjs` separately after the main suite releases the fixture ports. Both local scenarios passed.

- [x] Create an overnight reservation, filter the register by guest name, cancel from More actions, verify one unit returns to inventory and one simulated cancellation is recorded.
- [x] Create another booking, reject a deposit one centavo above the stay total, correct to the 50% deposit and check in. Verify checkout requires an explicit choice, rejects a duplicate receipt with different capitalization, then accepts a unique receipt and leaves a zero balance and one simulated confirmation.
- [x] Correct the amount and click Record deposit without blurring first. After checkout, check that Stay is read-only and guest details are editable.
- [x] Correct the invalid amount with focus still in the field and save on the first click.
- [x] Reopen a checked-out booking and verify stay details are read-only while the guest fields remain editable.
