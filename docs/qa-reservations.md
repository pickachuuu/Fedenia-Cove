# Reservations QA checklist

Run `node --test supabase/functions/operations-demo/{reservation-audit,inventory,rates}.test.mjs` in Bash or Zsh from the repository root. The tests use fictional in-memory bookings. They do not send mail, modify the shared demo, or charge anyone.

**Result** — All 22 checks passed. The 11 reservation audit cases also passed under Asia/Manila, UTC and America/Los_Angeles.

## Verified

- [x] Compare 500 seeded inventory scenarios against independent hourly counts, including cleaning, closures, whole-resort use, cancelled bookings and self-exclusion during edits.
- [x] Check 24-hour limits, midnight, leap day, minimum stays, deposit rounding, amount overflow and invalid dates.
- [x] Reject overcapacity, unavailable multi-room requests and past arrivals on create without partial records.
- [x] Check duplicate payment references, overpayment, deposit threshold, checkout balance, no-show, undo check-in and cancellation.
- [x] Check payment one millisecond before a hold deadline and rejection at expiry. Repeated expiry releases inventory only once.

## Regression checks

- [x] Pay ₱2,000 on an ₱8,000 two-night stay. Shortening it to one ₱4,000 night confirms the booking. Repeating the edit produces no duplicate confirmation.
- [x] Reject check-in and checkout before arrival. Reject moving a checked-in guest’s arrival to a future date.
- [x] Fully pay ₱8,000, check in and check out. Reject an extra night and an arrival time change. Permit a contact correction while preserving the original total.

Decide whether staff should be able to move a future reservation entirely into the past. Creation rejects past arrival, but editing currently allows it.

## Separate integration checks

- [x] [Local PostgreSQL](qa-checklist.md) tested two simultaneous connections for one unit, booking versus closure, stale retries and expiry committed before delayed payment.
- [ ] Repeat with actual hosted sessions. Verify the cutoff when no expiry worker has yet saved the expired state.
