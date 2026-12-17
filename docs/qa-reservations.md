# Reservations QA checklist

Run `node --test supabase/functions/operations-demo/{reservation-audit,inventory,rates}.test.mjs` in Bash or Zsh from the repository root. The tests use fictional in-memory bookings. They do not send mail, modify the shared demo, or charge anyone.

**Result** — 19 passed, 3 known failing assertions marked TODO, 0 unexpected failures. The same results held under Asia/Manila, UTC and America/Los_Angeles. A successful exit code alone does not clear the TODOs.

## Verified

- [x] Compare 500 seeded inventory scenarios against independent hourly counts, including cleaning, closures, whole-resort use, cancelled bookings and self-exclusion during edits.
- [x] Check 24-hour limits, midnight, leap day, minimum stays, deposit rounding, amount overflow and invalid dates.
- [x] Reject overcapacity, unavailable multi-room requests and past arrivals on create without partial records.
- [x] Check duplicate payment references, overpayment, deposit threshold, checkout balance, no-show, undo check-in and cancellation.
- [x] Check payment one millisecond before a hold deadline and rejection at expiry. Repeated expiry releases inventory only once.

## Reproduced defects

- [ ] **Deposit after edit.** Pay ₱2,000 on a ₱8,000 two-night stay. Shorten to one ₱4,000 night. The remaining deposit becomes zero but the regular reservation stays pending without a confirmation. Reevaluate the threshold for regular stays in `workspace.ts` as well as exclusive packages.
- [ ] **Early check-in.** Confirm a booking arriving tomorrow. The UI hides check-in, yet the shared command accepts it. Enforce the property date at the command boundary.
- [ ] **Completed stay.** Fully pay ₱8,000, check in and check out. Extending the reservation by one night changes the total to ₱12,000. Reject stay edits after checkout while allowing explicitly supported contact corrections.

Remove each TODO marker when its assertion passes. Decide whether staff should be able to move a future reservation entirely into the past. Creation rejects past arrival, but editing currently allows it.

## Separate integration checks

- [ ] Race two authenticated sessions for the final unit and verify exactly one committed booking. Repeat against a closure or capacity reduction, reload both sessions and check for orphaned guest or communication records.
- [ ] Race a payment against hold expiry using database time, then verify balances, inventory, notification history and stale-save behavior. The in-memory tests establish sequential behavior only.
