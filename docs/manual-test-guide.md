# Fedenia Cove · Manual test guide

96 cases across the website and Operations. Start with the ten-case end-to-end run.

## Prepare the test property

1. Use a disposable demo property with the current migration and Edge Functions. Start npm run dev:website and npm run dev:operations in separate terminals. Default routes are http://localhost:4321/book/, /manage-booking/ and http://localhost:4323/reservations. Both apps must share one Supabase property. The isolated day-visit preview and temporary Operations workspace cannot verify this handoff.
2. Use browser A for the guest, a private window B for a competitor and a separate staff profile for Operations. Use fictional names, unique test receipt references and an email inbox you control. Website private links need configured mail. Staff test emails use the configured test inbox. Payments are simulated.
3. Choose D at least 10 days ahead, in Manila time. D+2 means two calendar days after D. Use a published Suite with one physical unit, capacity two or more, ₱4,000 per night, 50% deposit, no extra fees or discounts and three empty nights. For other tests prepare a two-unit Twin type, a pricier alternative and a dual-use room. Substitute actual rates and recalculate if needed.
4. Run A01–A10 together. Use fresh bookings or unused dates for independent cases. For G10–G15 use today’s arrivals. Check Operations after refreshing. Record the reference and actual result. Never paste access links, passwords, guest details or payment secrets into notes.
5. Use Blocked for missing prerequisites and N/A for features outside your environment. Treat double bookings, duplicate charges, lost original stays, wrong balances and unauthorized access as release blockers. Stop that flow, save evidence and retest on a fresh record.

## Run log

Build / date / property / tester / device · ____________________________

Record the case ID, booking reference, actual result and evidence for each failure or blocker. Check a box only after observing the expected result.


## A · First run · protect the last room

- [ ] **A01 · Connect both apps** — Sign in to Operations as admin. Open Reservations → Calendar and expand your test space. In browser A, open /book/ for the same dates. Refresh both.
  - **Expected** — The published space, availability and dates match. If they differ, check the project, property, publication and date rules before continuing.

- [ ] **A02 · Quote the original stay** — A · Choose the single-unit Suite for two nights starting D, two guests, no extras. View trip → Continue to booking. Enter fictional details and your test email. Review the quote.
  - **Expected** — One Suite, two nights, ₱8,000 total, ₱4,000 deposit, ₱4,000 remaining after deposit. No hold merely for browsing.

- [ ] **A03 · Reserve before paying** — Accept the terms, choose 50% and continue to payment. Pause. In Operations refresh the register. In browser B search the same nights and try to reserve the Suite.
  - **Expected** — One pending booking holds the only unit for up to 10 minutes. B cannot secure it. No payment has been credited.

- [ ] **A04 · Decline, retry and confirm** — A · Simulate a decline, refresh the same tab, then simulate success before expiry. Record the booking reference. Refresh Operations and reopen the record.
  - **Expected** — The decline gives no credit. The timer continues. Success produces one confirmed booking, one ₱4,000 receipt and a ₱4,000 balance. No duplicate after reload.

- [ ] **A05 · Open the private booking** — A · At /manage-booking/ enter the reference and matching email. Follow the latest single-use email link. Compare the reservation with Operations.
  - **Expected** — Same dates, total, paid amount and balance. Check the guest screen for leaked staff notes, private unit IDs or receipt references.

- [ ] **A06 · Price an extra night** — A · Edit dates and guests. Move checkout from D+2 to D+3. Check revised price. Do not proceed yet. B · Search D+2 to D+3.
  - **Expected** — ₱12,000 new total, ₱6,000 required deposit, ₱4,000 paid and ₱2,000 due now. B can still see the extra night. Original checkout remains D+2.

- [ ] **A07 · Protect both stays** — A · Continue to payment. B · Refresh and try to book the extra night. In Operations check the original nights and try a conflicting maintenance block for that unit on the extra night.
  - **Expected** — A sees a countdown. Both original nights remain protected. The extra night is held. Neither B nor staff can claim it. The original reservation stays confirmed and unchanged.

- [ ] **A08 · Recover and release** — A · Simulate decline, refresh and check the remaining time. Choose Cancel changes. Refresh both apps. B · Check the extra night again.
  - **Expected** — The same hold resumes without resetting. Cancellation frees only the extra night. The original two nights and ₱4,000 payment remain.

- [ ] **A09 · Complete the extension** — Repeat A06–A07. This time simulate success. Refresh A, B and Operations. Compare the booking, payments, calendar and change history.
  - **Expected** — Same reference, three nights, ₱12,000 total, ₱6,000 paid, ₱6,000 outstanding. Exactly one new ₱2,000 credit. The extra night is booked and the temporary hold is gone.

- [ ] **A10 · Reconcile and close the run** — Filter Operations by the reference, inspect Communication and Activity, then compare Reports for the test dates against your starting values. Leave the booking for follow-up tests or cancel it during cleanup.
  - **Expected** — One actual stay, no additional reservation for the hold, no duplicate credits. Reports distinguish booked value from collected money. Email failure must not reverse payment.


## B · Guest website and checkout

- [ ] **B01 · Explore a listing** — Visit Home, About, Accommodation, Activities, Dining and Contact. Try navigation, service links, filters, gallery, back, and Book Now from a listing.
  - **Expected** — Links, photos, amenities, rates and room identity agree. Going back retains the search where expected. Avoid sending real inquiries.

- [ ] **B02 · Validate search limits** — Try past dates, reversed dates, too many guests, a one-night stay under a two-night minimum and a date beyond the booking horizon. Then correct each.
  - **Expected** — Invalid input is blocked or explained. Same-day dates are valid only for a supported visit. A valid search recovers.

- [ ] **B03 · Build a multi-room trip** — Add two rooms of the same type and one different type. Adjust guest counts, remove a room, close with the arrow, reopen, then press Escape.
  - **Expected** — Counts, capacity, nights and total update together. Both close actions preserve selections. No duplicate line or negative quantity.

- [ ] **B04 · Review charges and terms** — Add breakfast, change its quantity, apply a valid promo and then try an expired one. Compare the line items with Operations. Try proceeding without terms.
  - **Expected** — Only eligible discounts apply. Per-person and per-night amounts scale correctly. Terms must be accepted before payment.

- [ ] **B05 · Clear or abandon checkout** — Start checkout and explicitly release the hold. Repeat on fresh dates and leave the page closed for over ten minutes. Refresh availability.
  - **Expected** — Explicit release is immediate. An abandoned hold expires without a guest click. No confirmation, credit or inventory leak.

- [ ] **B06 · Pay in full** — Book fresh dates using Pay in full. Use simulated success. Reload and compare with Operations.
  - **Expected** — Paid equals the quote, balance is zero and only one confirmed stay exists. The deposit is not charged again.

- [ ] **B07 · Price or availability changes** — Keep a quote open. In Operations change the test rate or reserve the last room before the guest continues. Restore the setting afterward.
  - **Expected** — A stale or unavailable quote cannot be silently accepted. The guest must review updated terms or select available inventory.

- [ ] **B08 · No availability and recovery** — Search a sold-out period. Then use browser developer tools to block the availability request and reload. Unblock and select Retry.
  - **Expected** — A sold-out stay and a service error are distinguishable. Sample content cannot be booked as live availability. Retry restores the real listing.


## C · Day visits and mixed trips

- [ ] **C01 · Check rate types** — Compare All, Overnight and Day use. Inspect a day-only cottage, a dual-use room, and an overnight-only space.
  - **Expected** — Each appears only in eligible searches. Staff-only hourly or fixed rentals stay off public checkout.

- [ ] **C02 · Book a day visit** — Choose one day package with 08:00–17:00 hours. Set expected arrival to 10:00 and complete simulated checkout. Inspect Day view.
  - **Expected** — The entire published window and cleaning buffer are reserved. Arrival at 10:00 does not release the morning.

- [ ] **C03 · Change expected arrival** — Use Manage Booking before the visit. Set another valid time, refresh, clear it, then try before opening and at closing.
  - **Expected** — Valid changes persist in Operations. Invalid times are refused. The package end, price, inventory and payments stay unchanged.

- [ ] **C04 · Test adjacent stays** — On one dual-use unit, book an overnight stay ending at noon. Try a day visit starting at 08:00 that day. Reverse the order for a visit ending at 17:00 and a 14:00 check-in.
  - **Expected** — Neither overlapping pair can be sold. An available non-overlapping period after cleaning remains bookable.

- [ ] **C05 · Combine two groups** — With All selected, add an overnight room and a day visit. Set separate dates, counts and extras. Use Edit trip, return to checkout and pay once.
  - **Expected** — Both groups survive editing. Two linked references appear. Their credits add up to the single payment. Manage each independently.

- [ ] **C06 · Lose one group before payment** — Prepare a mixed quote. Have B take the last day space before A continues. Separately, start a valid mixed hold and release it.
  - **Expected** — The failed attempt creates no partial overnight hold. Releasing the valid hold frees both groups together.

- [ ] **C07 · Review visit changes** — Move a future day package to different dates or a different published space. Check the new hours and submit the request.
  - **Expected** — The published window is quoted again. Inventory or price changes go to staff. Arrival-time-only edits use C03.


## D · Manage Booking · modifications

- [ ] **D01 · Protect private access** — Try a wrong email and then the correct email. Open the valid link twice. On a separate booking leave the link unused for 15 minutes. Test an expired session after 30 minutes.
  - **Expected** — Lookup does not disclose whether a booking exists. Only the correct inbox receives access. Reused or expired credentials require a fresh link. Avoid repeated lookups on one reference.

- [ ] **D02 · Add another room of the same type** — Start with one Twin on empty dates. Increase to two, review, pay any shortfall and inspect the unit assignments.
  - **Expected** — Two distinct physical rooms cover the entire stay. The original room remains secured through payment. Try a third room beyond stock and expect refusal.

- [ ] **D03 · Add a different room type** — Add one Suite to a Twin booking. Verify both prices and counts. Complete the payment if required.
  - **Expected** — Both room types appear under the same reference with the correct combined capacity and balance.

- [ ] **D04 · Remove a room without a refund** — Book two identical ₱4,000 rooms for one night, two guests, 50% paid. Remove one room outside the cutoff and confirm.
  - **Expected** — ₱4,000 remains booked and already paid. One unit is freed, one remains. No money is refunded or charged.

- [ ] **D05 · Remove a room with a refund** — Repeat D04 on a fully paid booking. Submit the reduction, then review it in Operations.
  - **Expected** — The ₱4,000 excess is flagged. Staff review is required. No automatic refund or early release during review.

- [ ] **D06 · Reject an invalid removal** — Try removing the last room. Also remove a room when the remaining capacity is too small.
  - **Expected** — Cannot submit an empty or overcrowded stay. The guest can select a replacement, reduce guests or discard edits and request cancellation.

- [ ] **D07 · Switch or upgrade rooms** — Switch a Twin to a more expensive Suite outside the cutoff. Start payment. Check both types in Operations. Cancel once, then repeat and pay.
  - **Expected** — Original and replacement are protected while paying. Cancellation restores the previous arrangement. Success releases the old unit and credits the difference due.

- [ ] **D08 · Downgrade or swap at equal price** — Move to a cheaper available room with enough capacity and no excess payment. Repeat with an equally priced room.
  - **Expected** — The balance decreases or stays equal. No extra payment when covered. Check the replacement assignment and released unit.

- [ ] **D09 · Reschedule across dates** — Move a two-night booking one day later so one night overlaps. Repeat on completely separate dates. Confirm each eligible edit.
  - **Expected** — The booking does not compete against itself. Only the new dates remain reserved after success. Original dates remain safe until then.

- [ ] **D10 · Shorten a stay** — Reduce a four-night stay to three. Repeat with enough prepaid money to exceed the new total.
  - **Expected** — A covered deposit with no overpayment permits confirmation. An excess payment routes to staff review.

- [ ] **D11 · Increase and reduce guests** — Change two guests to three inside capacity, then back to two. Repeat above capacity. Use a space with extra-person fees.
  - **Expected** — Guest fees and per-person extras recalculate. Additional deposit is requested when needed. An over-capacity request cannot be saved.

- [ ] **D12 · Edit extras** — Add, increase, decrease and remove breakfast. Try above its limit. Check for staff-only activities and a promo-code editor.
  - **Expected** — Only permitted quantities can be saved. Agreed prices and receipts remain. An extras-only increase on a confirmed stay updates its balance without reopening the deposit. Guests cannot edit activities or promo codes.

- [ ] **D13 · Combine edits** — Change dates, add a room, reduce guests and change breakfast in one proposal. Have B take the new room after preview.
  - **Expected** — The entire proposal fails together. No partial dates, extras, guest or payment changes. Retry with available inventory and compare every line.

- [ ] **D14 · Check automatic versus staff routing** — Try eligible changes far ahead, then within the configured cutoff, with a staff-locked assignment, a booked activity, changed terms, or a promotion that no longer qualifies.
  - **Expected** — The guest sees whether changes apply immediately, require payment or need staff. A review reason is shown for exceptions. The saved cancellation window currently doubles as the inventory-change cutoff.

- [ ] **D15 · Check read-only bookings** — Open a cancelled, checked-in, checked-out or already-started reservation using its valid guest access where available.
  - **Expected** — Guest edits are unavailable. In-house extensions are handled in Operations.


## E · Payment failures and competing users

- [ ] **E01 · Let a change expire** — Repeat A06–A07 on a fresh booking. Close A without cancelling. After ten minutes refresh B and Operations before reopening A.
  - **Expected** — B can book the extra night without A returning. A retains the original reservation and prior payments. Expired is visible on refresh.

- [ ] **E02 · Race two customers** — Prepare A’s one-night extension and B’s new checkout for the last unit before either starts payment. Trigger Continue to payment in both windows as closely together as possible. Repeat in reverse order.
  - **Expected** — Only one gets a valid hold. The loser sees unavailable or must refresh. Release the winner before repeating. Use J01 for a truly simultaneous race.

- [ ] **E03 · Use two tabs** — Open two signed-in views of the same reservation. Start the same modification in both. Try another change while the hold is active.
  - **Expected** — There is one active attempt and a single deadline. No second hold, reset timer or conflicting change. Refresh a stale tab.

- [ ] **E04 · Interrupt payment** — Start a hold, disconnect the browser, try payment, reconnect and refresh the booking before retrying.
  - **Expected** — The stored state determines whether payment succeeded. If confirmed, no second credit. Otherwise a valid hold can resume. Never retry an uncertain real payment blindly.

- [ ] **E05 · Change staff records during payment** — While A has a hold, try a staff edit, cancellation, payment, refund where eligible, or reassignment on that reference.
  - **Expected** — Conflicting actions are refused. After release or expiry, refresh Operations and verify normal eligible edits work again.

- [ ] **E06 · Check price protection** — In a disposable environment start a payment hold. Change the test space rate for subsequent bookings. Finish the held payment, then request a new quote.
  - **Expected** — The held quote keeps its agreed price and receipt amount. A new quote uses the updated rate. Restore pricing.


## F · Review, cancellation and refunds

- [ ] **F01 · Request staff review** — Add a message to an otherwise eligible modification. Submit it. Open Reservations → Requests. Compare before and after. Try withdrawing from the guest screen.
  - **Expected** — One pending request, original booking intact. A quote alone holds no extra inventory. Withdrawal removes the actionable request and preserves history.

- [ ] **F02 · Approve without a shortfall** — Submit another low-risk edit with a message. Staff open Review and approve. Refresh Manage Booking.
  - **Expected** — Staff see a fresh availability check. Approved changes appear once, with the same reference and prior credits.

- [ ] **F03 · Approve for payment** — Submit a more expensive change with a message. Staff choose Approve for payment. Check the calendar before A returns, then A starts checkout and pays.
  - **Expected** — Awaiting payment holds no inventory. Starting payment rechecks and holds it. Only successful payment changes the original stay.

- [ ] **F04 · Lose rooms after approval** — Repeat F03 but let B take the replacement before A starts payment.
  - **Expected** — A cannot pay for unavailable rooms. Original booking is untouched. Withdraw and choose new dates.

- [ ] **F05 · Reprice a pending request** — Change a test rate while a request is pending. Reopen Review, send the revised quote, have A accept and resubmit, then review again.
  - **Expected** — The old amount cannot be silently accepted. New consent is required. The revised deposit is collected if due.

- [ ] **F06 · Decline or withdraw** — Decline a pending request without a reason, then add a reason and confirm. On a separate request withdraw as guest and try approving a stale staff view.
  - **Expected** — A reason is required for decline. The guest sees the response. Neither case changes the stay or permits stale approval.

- [ ] **F07 · Cancel before and inside cutoff** — Request cancellation on separate far-future and near-arrival stays. Try staff approval, then admin approval for the late one.
  - **Expected** — Pending requests keep inventory. Late cancellation requires admin. Approval releases inventory, closes guest editing and retains payment history.

- [ ] **F08 · Reconcile refunds** — As admin use a cancelled paid booking. Record a partial external test refund with a unique reference. Try a duplicate and an amount above the refundable balance. Record the remainder.
  - **Expected** — Only valid entries persist. Net paid and refunded totals agree in both apps. No automatic transfer. Cancelled stays show no deposit or balance due.


## G · Operations · front desk

- [ ] **G01 · Create a staff reservation** — Reservations → New reservation. Select future dates, guest count, rooms, extras and guest. Add an internal note. Review and save. Reload and search by name and reference.
  - **Expected** — One pending stay with the expected deposit, unit assignments and note. The website shows reduced stock. No staff note appears on guest pages.

- [ ] **G02 · Record deposits and payments** — On an ₱8,000 stay with 50% terms, record ₱2,000 then another ₱2,000 with separate references. Retry one reference with different capitalization. Attempt overpayment.
  - **Expected** — The stay remains pending after the first payment and confirms after the second. One confirmation. Duplicate references and excess amounts are refused.

- [ ] **G03 · Adjust a pending stay** — On another ₱8,000 pending booking with ₱2,000 paid, shorten it to one ₱4,000 night under 50% terms.
  - **Expected** — The existing ₱2,000 meets the revised deposit. Booking confirms once and the unused night becomes available.

- [ ] **G04 · Assign and move physical rooms** — Create a future booking with automatic assignment. Use Change room, pick an available same-type room and give a reason. Try an occupied target. Repeat with a manually chosen unit.
  - **Expected** — Only valid moves persist. The assignment changes without altering the agreed charges or payments. Locked choices are respected.

- [ ] **G05 · Check room continuity** — On a two-unit type block unit 1 for the first night and unit 2 for the second. Search for both nights together. Reopen each block afterward.
  - **Expected** — A free unit each night does not count as a continuous room. A stay cannot silently switch physical units midway.

- [ ] **G06 · Test manual relocation** — If Operations offers a relocation to free a continuous stay, inspect the other booking and proposed unit. Cancel once, then accept on an eligible test booking.
  - **Expected** — No move on cancel. An accepted move and new booking save together. A stale or occupied target blocks both.

- [ ] **G07 · Inspect day and week calendars** — Switch Day and Week. Expand a type, filter one unit, locate by guest, open the booking and return. Repeat with an active modification hold.
  - **Expected** — Dates and exact hours match the register. Temporary spans show Payment hold. Original and proposed inventory are protected without counting two sales.

- [ ] **G08 · Record walk-in and timed stays** — Create a same-day walk-in. On configured staff-only spaces try fixed duration and hourly reservations, including invalid times and a midnight boundary if offered.
  - **Expected** — Only eligible schedules save. End times, charge periods, cleaning and conflicts agree with Day view.

- [ ] **G09 · Reserve the entire resort** — Choose empty dates and an enabled whole-resort package. Create it, try booking one room inside its window and repeat in the opposite order.
  - **Expected** — Exclusive occupancy conflicts both ways, including active modification holds. Cancellation or expiry frees eligible units.

- [ ] **G10 · Check in** — Create a reservation for today and satisfy its deposit. Try early check-in on a future stay, then check in today's booking. Verify the in-house list.
  - **Expected** — A future stay cannot check in. Today’s stay checks in once after occupancy and cleaning checks. A multi-room booking checks in together.

- [ ] **G11 · Correct an accidental check-in** — Use Undo check-in on an eligible test stay and repeat check-in. Try moving the occupied guest to another room.
  - **Expected** — Check-in state and history update. Existing credits remain. No occupied-room reassignment.

- [ ] **G12 · Hold an occupied extension** — For an in-house booking with a free following night, edit departure to add a ₱4,000 night. Choose Hold extension. Look in Requests and try a competing booking.
  - **Expected** — Original checkout remains until verification. The additional night is held. If there is no prepaid surplus, the full ₱4,000 increase is due even under 50% deposit terms.

- [ ] **G13 · Verify or release the desk hold** — Release the first hold. Start again. Try an existing receipt reference, then enter a new one and select Record payment and extend. Separately let one expire.
  - **Expected** — Release or expiry preserves the original stay. A duplicate receipt is refused. A valid receipt extends once, keeps the occupied unit and leaves earlier unpaid balances intact.

- [ ] **G14 · Settle and check out** — Attempt checkout with an outstanding balance. Check the available settlement choices. Record the exact remainder with a unique reference and complete checkout.
  - **Expected** — Final payment and checkout are recorded once. Balance is zero. Dates and charges are locked. A contact correction is still possible.

- [ ] **G15 · No-show and staff cancellation** — On separate test stays mark a due arrival as a no-show and cancel a pending reservation. Try a future no-show and invalid checkout.
  - **Expected** — Only eligible actions succeed. Inventory is freed once. No-show does not send a cancellation notice. Staff cancellation retains history.

- [ ] **G16 · Check cleaning and overdue stays** — Use a unit ending at noon with 30 minutes of cleaning. Try a 12:15 start and a 12:30 start on a timed rate. Before check-in verify the previous guest has checked out.
  - **Expected** — Cleaning blocks the first start. The boundary is available if otherwise free. An unclosed in-house stay prevents the next check-in.


## H · Property configuration and back office

- [ ] **H01 · Create and publish a space** — Admin → Spaces → Add space. Set occupancy, physical units, hours and rate. Save privately, then add a short description and publish. Rename and unpublish.
  - **Expected** — The listing appears only when eligible and published. A rename preserves its identity. Unpublishing does not delete existing reservations.

- [ ] **H02 · Manage photos** — Upload test images, frame them, reorder, add captions and reload. Try invalid input. Verify the guest gallery, then remove a test photo.
  - **Expected** — Images keep their captions and order. Invalid files do not replace saved content. Private assets are unavailable to anonymous visitors.

- [ ] **H03 · Manage units and closures** — Rename a free unit, archive and restore it. Try archiving a committed unit. Block two units for maintenance, then release one early.
  - **Expected** — Only eligible units archive. Calendar and website counts change correctly. Releasing one does not reopen the other.

- [ ] **H04 · Rates and policies** — Record original settings. In the isolated property test a weekend adjustment, season and date override. Preview and disable them. Change deposit, advance limits and maximum stay.
  - **Expected** — Specific date beats season, then weekday. New quotes follow current terms. Previously agreed bookings retain saved prices and terms. Restore settings.

- [ ] **H05 · Fees, extras and activities** — Set included guests and a fee, configure breakfast and add a staff activity with a quantity limit. Book, then edit the catalog and reopen the reservation.
  - **Expected** — Charges follow the configured basis and limits. Saved lines retain agreed amounts. Staff activities remain off guest self-service and consume no room nights.

- [ ] **H06 · Promotions** — Try an eligible code, a wrong code, a minimum stay failure and a usage cap. Shorten a discounted booking below eligibility.
  - **Expected** — One eligible discount only. Invalid uses are refused. Losing the promotion is visible before consent. No post-booking code replacement.

- [ ] **H07 · Guest profiles and duplicates** — Create a guest. Start another booking with matching email or mobile and select the existing profile. Test intentional separation with fictional data.
  - **Expected** — A duplicate prompts a choice. Linked stays appear under the same guest. Explicitly separate guests retain distinct histories.

- [ ] **H08 · Contact corrections and notes** — Edit one booking contact. Then edit the guest profile. Add a guest note and a separate booking note. Use a restricted login to inspect visibility.
  - **Expected** — Profile and booking edits do not rewrite each other. Notes remain scoped correctly. Restricted staff and guests do not see private notes.

- [ ] **H09 · Communication history** — Confirm, edit a stay, correct contact details, pay the balance, and cancel a separate booking. Inspect Communication. Test a missing email, correct it and intentionally resend once.
  - **Expected** — Confirmation, material update and cancellation have distinct attempts. Contact-only edits and balance payments do not duplicate confirmation. Skipped or failed mail preserves the booking.

- [ ] **H10 · Templates and schedules** — In Settings → Email templates, preview examples at phone and desktop sizes. Send a test only to a controlled inbox. Pause and resume a test schedule. Check history.
  - **Expected** — Correct recipient and template. Test sends are separate from reservations. Accepted is distinct from delivered. Mark blocked if the mail service or scheduler is absent.

- [ ] **H11 · Reports and export** — Filter by Manila date, status, space and source. Compare totals before and after one known payment, extension, cancellation and refund. Export CSV.
  - **Expected** — Dates and filters agree with source records. Temporary holds do not generate revenue. Refunds are distinguishable from receipts. No private guest contacts, notes or credentials in the export.

- [ ] **H12 · Activity history** — Open My activity and Activity log. Compare the booking reference, action, actor and time for a staff edit and payment. Check Global and a restricted role.
  - **Expected** — My activity stays personal. Broader records follow grants. The global booking feed excludes contacts, receipts and staff identities.

- [ ] **H13 · Legacy relocation list** — If migrated overnight cottages exist, open Register → Needs relocation. On a fictional case review a replacement sleeping space, charges and assignment before saving.
  - **Expected** — Only affected records appear. The booking stays intact until a deliberate save. Mark not applicable when no legacy records exist.


## I · Access, resilience and usability

- [ ] **I01 · Sign in and out** — Open a protected route signed out, try an invalid login, then sign in with a test admin. Visit dashboard cards and sidebar routes. Sign out and try browser Back.
  - **Expected** — Protected pages require authentication. Navigation reaches the expected records. Signed-out users cannot reopen private data.

- [ ] **I02 · Staff and permissions** — In an isolated property create a test employee in Team. Test a reservations role and a calendar-only role in a different profile. Try hidden routes directly.
  - **Expected** — Access follows grants. Calendar-only staff see availability and holds without guest details or receipts. Restricted users cannot save unauthorized actions.

- [ ] **I03 · Revoke during editing** — Open a draft as the test employee. In admin remove that employee’s edit grant or deactivate that test membership. Try saving without refreshing. Restore access afterward.
  - **Expected** — The stale editor cannot write. A fresh session shows the revised permissions. Keep your working admin account untouched.

- [ ] **I04 · Recover a password** — Use Forgot password on a disposable employee. Try a wrong code, then a valid code and a new password. Test reuse and fresh sign-in.
  - **Expected** — Invalid or reused codes fail. The new password works after fresh sign-in. Record blocked if the test inbox or recovery SMTP is unavailable.

- [ ] **I05 · Concurrent staff edits** — Open one booking in two staff sessions. Save a change in A, then submit a conflicting stale change in B.
  - **Expected** — B gets a conflict or refresh prompt. A’s change remains. Review the refreshed record before retrying.

- [ ] **I06 · Offline and interrupted save** — Disconnect a staff draft, try saving, reconnect and wait for synchronization. On another draft throttle the network and click Save repeatedly.
  - **Expected** — No offline write. Draft survives where supported. One confirmed save at most. Check history or Needs review before repeating an uncertain action.

- [ ] **I07 · Continuity rehearsal** — On a disposable property only, inspect Continuity, generate the restricted Manila list, schedule a short maintenance window and test guest checkout and staff writes. End the window.
  - **Expected** — The list excludes unnecessary private fields. Maintenance prevents changes and explains the restriction. Normal operation resumes afterward.

- [ ] **I08 · Phone, keyboard and touch** — Repeat A02–A09 at 320–390 px and desktop. Open the trip drawer, calendar and staff dialogs. Try Tab, Shift+Tab, Enter, Escape, the back arrow and text zoom.
  - **Expected** — Controls remain reachable. Focus stays in modal dialogs and returns on close. No horizontal page overflow or hidden payment actions. Closing the drawer preserves selections.

- [ ] **I09 · Cleanup and retest** — Record all test references. Release outstanding holds, cancel unused fictional stays, restore rates, closures, publication, roles and schedules. Recheck calendar and reports.
  - **Expected** — No unintended active holds, closures or changed policies. Keep audit history. Do not erase receipts or issue real refunds to clean up a test.


## J · Controlled checks · separate from manual sign-off

- [ ] **J01 · True simultaneous writes** — From the repository root run npm run test:api with the disposable database dependencies. Look for the extension test and the checkout race.
  - **Expected** — Exactly one holds the last room. The losing request cannot overwrite the winner. Lost responses and duplicate submissions leave one credit.

- [ ] **J02 · Late receipt and database deadline** — Run npm run test:api and npm run test:database. Inspect the late extension payment and transaction deadline cases.
  - **Expected** — Expired inventory can be resold. A late successful simulation enters Payment review without reclaiming inventory. Only an authorized admin resolves it after separate reconciliation.

- [ ] **J03 · Deterministic rules and browser regression** — Run npm test for business rules. For the full local regression run npm run test:operations and npm run build:website with the prerequisites in docs/operations-readiness.md.
  - **Expected** — Keep the test summary and first failure. A missing fixture, browser or service is Blocked. Automated passes are separate from manual observations.

- [ ] **J04 · Provider and operational readiness** — Track live-provider authentication, delayed and duplicate events, settlement and refunds, real delivery callbacks, backups and restore drills separately in staging. Use docs/operations-readiness.md and docs/continuity-drill.md.
  - **Expected** — Leave blocked until independently demonstrated. Simulated payment and captured mail cannot establish production readiness.
