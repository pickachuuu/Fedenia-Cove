# Fedenia Cove booking test report

26 December 2026 · 9:10 PM onward Manila · Codex · macOS arm64 · Node 26.15.0 · 35e0e57 with local changes

**Sign-off remains open.** The last-room booking and extension completed successfully. One calendar navigation defect and one benchmark failure remain. Hosted provider, identity and delivery checks are incomplete.

| Result | Cases | Meaning |
|---|---:|---|
| Pass | 65 | Observed core outcome in the UI, a browser regression, or the prescribed controlled test. Mixed cases include supporting service checks. |
| Logic verified | 21 | Verified through APIs, database or rules. Full manual UI sequence remains open. |
| Partial | 5 | Some guide steps could not be demonstrated. |
| Fail | 2 | A tested path or assertion failed. |
| Blocked | 3 | A required external service or operational demonstration was unavailable. |

## Findings

1. **G07 · Show stay on calendar loses the booking date after a direct link.** Open Operations at `/reservations?reference=<reference>` for a future booking. Choose **Show stay on calendar**. The calendar showed 21–27 December 2026 without the booking. Reproduced for WEB-66B7F1B3B7780B624A94 (15 January) and WEB-28716519EAA4C2ED79F7 (4 June). Searching Register for the same reference first opened the correct week. That path is a working workaround. Day and Week inventory checks passed.
2. **J03 · Weekly availability benchmark fails.** `tests/performance/reservations.mjs:83` expects two overnight units for all 20 types for seven days. Six day-only cottages returned zero. An isolated diagnostic expecting zero for timed-only rows passed at 1,000, 5,000 and 10,000 reservations. This points to a fixture expectation problem. The repository test remains unchanged and fails on rerun.
3. **Guest wording.** The awaiting-payment detail in Manage Booking rendered “1 guests” for WEB-E928FD1E2378CBC73786. See `apps/website/src/components/ManageBooking.tsx:49`.
4. **Staff payment labeling.** The history for the main website booking called the simulated online credits “Offline deposit recorded”. Amounts and receipt counts reconciled. The label could mislead staff about the channel.
5. **Offline message.** The guest saw “Failed to fetch” on interrupted payment. Reopening the booking recovered the hold, and retry credited once.

### Calendar comparison

Both captures used WEB-6F22DAA461C439BE087F, booked for 27–29 January 2027. Each capture shows the week selected after clicking **Show stay on calendar**.

| From a direct reservation link | From Register search |
|---|---|
| ![Incorrect week of December 21](calendar-direct-link.png) | ![Correct week of January 25](calendar-register-search.png) |

## First run

WEB-66B7F1B3B7780B624A94 · Suite 101 · two guests · 15–18 January 2027

| Stage | Total | Paid | Outstanding | Inventory |
|---|---:|---:|---:|---|
| 15–17 January confirmed | ₱8,000 | ₱4,000 | ₱4,000 | Original two nights |
| Extra night on hold | ₱8,000 | ₱4,000 | ₱4,000 | Original stay and extra night protected |
| Change withdrawn | ₱8,000 | ₱4,000 | ₱4,000 | Only the extra night reopened |
| 15–18 January confirmed | ₱12,000 | ₱6,000 | ₱6,000 | Three nights under one reference |

Stay-date reporting showed one stay. Payment-date reporting on 26 December showed ₱6,000 collected for this reference. The true concurrent race, late receipt and lost-response tests passed. No duplicate credit, oversale or lost original stay was observed in these checks.

## Environment and regression results

The local run used separate Chromium profiles, migrated disposable PostgreSQL, the real reservation Edge handlers and local substitutes for Supabase Auth and PostgREST. Mail was captured locally and payments were simulated. Staff browser regression also used WebKit and in-memory fixtures. No hosted property was used. A captured private link was opened on the isolated website port with its original token. No external messages or real payments were sent.

The first sandboxed attempt could not launch servers. After permission changes, orphaned shared-memory segments from that failed test startup were cleared. The original website test port 4695 was occupied. Three website scenarios initially timed out. Temporary copies used port 4795 for the site and matching link origin. The main shared-property rehearsal used ports 4895 and 4872. The existing listener was left running.

| Check | Observed result |
|---|---|
| npm test | 125 passed |
| Email delivery and scheduling | 7 passed |
| Deno checks and Operations TypeScript | Passed |
| PostgreSQL and Edge suite | 26 passed, including local cold-copy restoration |
| API and continuity | 14 passed |
| System browser tests | Staff lifecycle passed. All four website test entries including navigation passed on the isolated rerun |
| Operations and recovery browser regression | 60 passed |
| Website production build | Passed, 24 pages. Static crawl found no missing local paths |
| Operations production build | Default Next build passed after access changed |
| Performance | Failed twice, see finding 2 |

The combined Operations command stopped at the initial port conflict. Subsequent stages were run separately. Test counts include nested cases and must not be added to the 96 guide cases.

## Case log

UI means browser interaction during this run. Browser means a repository browser regression. Mixed combines UI or browser observations with direct service or rule tests. API means direct calls to the local test services. Results reflect the stated scope, and do not establish live payment readiness.

| ID | Case | Result | Evidence | Observation |
|---|---|---|---|---|
| A01 | Connect both apps | Pass | UI | Suite 101 had one unit for 15–17 January in the refreshed weekly calendar and guest search. |
| A02 | Quote the original stay | Pass | UI | Two guests, two nights, ₱8,000 total, ₱4,000 due and ₱4,000 remaining. No record during review. |
| A03 | Reserve before paying | Pass | UI | One pending record with no credits. Competitor saw Sold out. API also rejected a second hold. |
| A04 | Decline, retry and confirm | Pass | UI | Decline left zero credits. Refresh and retry confirmed one ₱4,000 deposit. Reload retained one record. |
| A05 | Open the private booking | Pass | UI | Followed the captured private link and matched both dates and all amounts with Operations. Private fields absent in guest view and API checks. |
| A06 | Price an extra night | Pass | UI | Checkout moved from 17 to 18 January in preview only. ₱12,000 total, ₱6,000 required, ₱4,000 paid and ₱2,000 due. B could still add the extra night. |
| A07 | Protect both stays | Pass | UI | Countdown started at ten minutes. B saw Sold out, and the staff API refused a conflicting maintenance block. Original checkout stayed 17 January. |
| A08 | Recover and release | Pass | UI | Decline and reload kept the deadline, showing 9 minutes 53 seconds remaining. Withdrawal restored only the extra night and retained ₱4,000. |
| A09 | Complete the extension | Pass | UI | Three nights and two credits of ₱4,000 and ₱2,000 on one reference. Approved and withdrawn changes visible. B still saw Sold out. |
| A10 | Reconcile and close the run | Pass | UI | Staff history and Messages matched the two credits and one confirmation. Stay report showed one reservation and ₱12,000 booked. Payment-date export showed ₱6,000 collected. Delivery failure was tested separately. |
| B01 | Explore a listing | Pass | UI | Visited all six sections, filtered for Pearl, advanced gallery photos, returned with filter intact and followed Check Availability to the same room and amenities. |
| B02 | Validate search limits | Logic verified | API | Past, reversed, over-capacity, one night under a two-night minimum and beyond-horizon prices rejected. Corrected two-night rate was ₱8,000. |
| B03 | Build a multi-room trip | Pass | UI | At 320 px, two Twins and one Suite gave capacity eight and ₱24,000. Removing a Twin gave ₱16,000. Arrow and Escape retained selections and focus returned. |
| B04 | Review charges and terms | Pass | UI | Breakfast at two per guest per night cost ₱1,600. COVE removed ₱800. Operations saved ₱8,800. Unaccepted terms created no hold. Expired code also rejected by API. |
| B05 | Clear or abandon checkout | Pass | UI | Explicit release returned Suite immediately. A second untouched hold expired after ten real minutes with no credit. Abandonment was initiated via API. |
| B06 | Pay in full | Pass | UI | Paid ₱4,000 in full. Reload showed one confirmed stay, one credit and zero balance in Operations. |
| B07 | Price or availability changes | Pass | UI | Staff took the last unit after review. Website prompted a new availability check, with only the staff booking persisted. Cancelled it afterward. |
| B08 | No availability and recovery | Pass | UI | Sold-out message differed from service failure. Blocked availability produced Retry. Removing the block and reopening inventory restored Add to stay. |
| C01 | Check rate types | Pass | Browser | Day-only, dual-use and overnight rates followed All, Overnight and Day use. The Garden offered hourly and fixed plans to staff only. |
| C02 | Book a day visit | Pass | Mixed | 10 AM expected arrival kept the 8 AM–5 PM session. Staff Day view showed the full interval and cleaning. The saved cleaning allowance was 30 minutes. |
| C03 | Change expected arrival | Pass | Browser | Arrival changed and cleared without moving the reservation or payment. API refused 7:59 AM and 5 PM. |
| C04 | Test adjacent stays | Logic verified | API | Overnight blocked the morning visit. A visit blocked same-day overnight arrival and left the next night free. |
| C05 | Combine two groups | Pass | Browser | Mixed trip survived editing. Browser regression checked linked references and allocation. Also opened each companion independently on mobile with ₱4,000 and ₱1,000 credits. Separate extras covered in standalone checks. |
| C06 | Lose one group before payment | Logic verified | API | Competing day hold prevented a mixed checkout without consuming the Suite. Releasing a fresh mixed hold restored both schedules. |
| C07 | Review visit changes | Pass | Mixed | A 26 to 27 August change entered staff review and retained 8 AM–5 PM. A separate API case confirmed day package changes require review. |
| D01 | Protect private access | Pass | Mixed | Wrong and correct lookups had the same public response. Only matching mail arrived. Replay and a real 15-minute unused link failed. The session worked at 9:48:58 PM and returned HTTP 409 with no booking details at 9:49:03 PM, just after 30 minutes. |
| D02 | Add another room of the same type | Pass | Mixed | Twin expanded to 201 and 202 once paid. Third unit refused. |
| D03 | Add a different room type | Pass | Mixed | Suite 101 and Twin 201 shared one reference at ₱16,000 with ₱8,000 paid. |
| D04 | Remove a room without a refund | Pass | Mixed | Removal left ₱4,000 booked and paid, with one Twin available. The equivalent two-night reduction was also verified on mobile at ₱8,000. |
| D05 | Remove a room with a refund | Pass | Mixed | Fully paid reduction flagged excess for review. Both rooms remained assigned and ₱8,000 stayed credited. Staff saw the potential ₱4,000 refund and a stale approval was rejected after withdrawal. |
| D06 | Reject an invalid removal | Pass | Mixed | Empty selection and three people in two beds both rejected. |
| D07 | Switch or upgrade rooms | Pass | Mixed | Moving Twin to Villa protected both. Withdrawal freed Villa. Successful retry freed Twin and left ₱3,000 paid on ₱6,000. Browser replay used a one-night Twin to Villa upgrade. |
| D08 | Downgrade or swap at equal price | Pass | Mixed | Villa to Suite to equal-price Garden left ₱4,000 booked, ₱3,000 paid, and only Garden occupied. |
| D09 | Reschedule across dates | Pass | Mixed | Browser and API moves with one overlapping night and then disjoint dates succeeded. Previous nights reopened. |
| D10 | Shorten a stay | Pass | Mixed | Four nights shortened to three for ₱12,000 with ₱8,000 paid. Full prepayment routed to review and kept the fourth night. |
| D11 | Increase and reduce guests | Pass | UI | Two to three guests with breakfast cost ₱9,500 and required ₱750 more. Returning to two cost ₱8,800. Four guests disabled review. |
| D12 | Edit extras | Pass | UI | Breakfast quantities 2, 1 and 0 gave ₱9,600, ₱8,800 and ₱8,000. Upper limit disabled. Two credits stayed intact. No guest activity or promo editor. |
| D13 | Combine edits | Pass | Mixed | Rival blocked the combined change. Original dates, two guests, one room and ₱8,000 stayed intact. Retry saved two rooms, one guest, breakfast and new dates for ₱16,400. |
| D14 | Check automatic versus staff routing | Logic verified | Mixed | Verified immediate, payable and staff routing. Cutoff, locked unit, staff activity, new terms and lost promo each returned a reason. |
| D15 | Check read-only bookings | Pass | UI | Cancelled guest view had no edit actions. Fully refunded record showed zero net and no balance due. |
| E01 | Let a change expire | Pass | Mixed | After ten real minutes B could add the extra night before guest refresh. Guest saw expired with 29 January checkout and ₱4,000 still paid. |
| E02 | Race two customers | Logic verified | API | Tested each ordering. A held extension blocked checkout, and a held checkout blocked extension. Releasing either restored inventory. J01 covered simultaneous requests. |
| E03 | Use two tabs | Pass | UI | Two independent views of the same booking got one payment attempt and deadline. Stale refresh reflected withdrawal. A different proposal was refused by API. |
| E04 | Interrupt payment | Pass | UI | Offline payment displayed “Failed to fetch”. Reconnection and reload showed one existing credit. Retry produced one additional credit. |
| E05 | Change staff records during payment | Logic verified | API | Both staff cancellation and payment were denied during a guest payment. A normal payment succeeded after release. |
| E06 | Check price protection | Logic verified | API | Original ₱4,000 held rate and ₱2,000 credit survived a rate increase. After cancellation the same date quoted ₱4,800. Override removed. |
| F01 | Request staff review | Pass | Mixed | Message produced one pending request. Staff saw before and after. Withdrawing retained history and prevented approval. Preview left availability unchanged. |
| F02 | Approve without a shortfall | Pass | UI | Staff saw Rooms available and approved two guests to one. Reload showed one guest, original reference and original credit. |
| F03 | Approve for payment | Pass | UI | Awaiting payment left two Twins open. Starting payment reduced that to one. Only success extended the dates and added ₱2,000. |
| F04 | Lose rooms after approval | Pass | UI | Rival took the approved extra night. Guest saw zero available. Original checkout stayed intact and withdrawal succeeded. |
| F05 | Reprice a pending request | Pass | UI | Revised quote went from ₱12,000 to ₱12,800. Guest accepted and resubmitted, staff approved again and payment added ₱2,400. |
| F06 | Decline or withdraw | Pass | UI | Empty decline reason disabled confirmation. Guest saw the staff response in expanded history. Approval after withdrawal returned a stale-data warning. |
| F07 | Cancel before and inside cutoff | Pass | Mixed | Both cancellations held stock until approval and retained receipts. Staff API denied late approval. Admin approval freed both stays and closed guest edits. |
| F08 | Reconcile refunds | Pass | UI | Recorded ₱1,000, rejected duplicate and ₱3,001 against ₱3,000 remaining, then recorded ₱3,000. Guest saw ₱4,000 refunded, net zero, nothing due. |
| G01 | Create a staff reservation | Pass | UI | Created SAMPLE-074 with breakfast and an internal note. Name and reference searches worked after reload. Unit 101 held. Total ₱8,400, deposit ₱4,200. Note present in Notes. Staff-created reservations have no guest link. |
| G02 | Record deposits and payments | Pass | UI | First ₱2,000 kept SAMPLE-089 pending. Case-variant duplicate rejected. Second ₱2,000 confirmed once. ₱4,001 overpayment rejected. |
| G03 | Adjust a pending stay | Pass | UI | SAMPLE-090 shortened to ₱4,000. Its ₱2,000 confirmed the stay, generated one confirmation and reopened the night. |
| G04 | Assign and move physical rooms | Pass | Mixed | Moved SAMPLE-091 from 201 to 202 with a reason and no price change. Separate manual assignment locked 201 and refused an occupied move. |
| G05 | Check room continuity | Logic verified | API | Timed closures left one Twin open on each night but zero across both. Combined stay refused. Releasing both restored two. |
| G06 | Test manual relocation | Pass | Mixed | Discarding the relocation left SAMPLE-086 on 202. Approval moved it to 201 and assigned SAMPLE-088 to 202. Invalid paired creation rolled back in API checks. |
| G07 | Inspect day and week calendars | Fail | UI | Day and Week showed the hold and unit 101. Find booking and unit filter worked. Direct-link navigation failed twice. See finding 1. |
| G08 | Record walk-in and timed stays | Logic verified | API | Walk-in, fixed three hours at ₱900 and 11 PM to 1 AM at ₱600 saved. Wrong duration and same-date midnight end were refused. |
| G09 | Reserve the entire resort | Logic verified | API | Exclusive reservation closed all four published types. A single room or active modification blocked exclusive booking. Release reopened eligible stock. |
| G10 | Check in | Pass | Mixed | Future and duplicate check-ins denied. Today’s arrival appeared in-house. SAMPLE-085 checked in both units together. |
| G11 | Correct an accidental check-in | Logic verified | API | Undo and repeat check-in preserved credits. Occupied reassignment refused. |
| G12 | Hold an occupied extension | Pass | Mixed | SAMPLE-032 kept its original checkout. Requests required the full ₱4,000 increase and the held unit could not be booked. |
| G13 | Verify or release the desk hold | Pass | Mixed | Real ten-minute expiry and explicit release restored inventory. Duplicate receipt refused. Fresh verification kept unit 201, added ₱4,000 and left ₱2,000 due. |
| G14 | Settle and check out | Pass | UI | Both settlement choices visible. SAMPLE-032 settled exactly ₱2,000 at checkout. Stay locked and later contact correction succeeded. Separate SAMPLE-029 deliberately retained a balance. |
| G15 | No-show and staff cancellation | Logic verified | Mixed | Today’s no-show and a pending cancellation succeeded. Future no-show and invalid checkout rejected. Automated checks covered notification differences. |
| G16 | Check cleaning and overdue stays | Logic verified | Mixed | 12:15 PM rejected and 12:30 PM accepted after noon departure with 30 minutes cleaning. In-house collision covered separately by the rule suite. |
| H01 | Create and publish a space | Logic verified | API | New space started private. Publishing exposed two units, renaming retained identity, and unpublishing hid it while SAMPLE-073 persisted. |
| H02 | Manage photos | Partial | Browser | Chromium and WebKit exercised invalid input, upload, reorder, captions, reload, replacement and removal. Restricted access returned 403. Guest gallery used separate seeded photos, so end-to-end propagation of the new upload is unverified. |
| H03 | Manage units and closures | Logic verified | API | Renamed, archived and restored a free unit. Committed 201 refused archive. Two closures reduced Twin stock to zero. Separate releases restored one then two. |
| H04 | Rates and policies | Logic verified | Mixed | Weekday, season and date priced at ₱4,200, ₱4,400 and ₱4,800. A 25% deposit and new limits took effect. Existing terms stayed at 50%. Reset brought back ₱4,000 and ₱2,000. |
| H05 | Fees, extras and activities | Logic verified | API | Guest fee and breakfast scaled. Two rides allowed, three rejected. Activity absent from guest choices. Doubling catalog prices preserved the ₱9,800 saved stay. |
| H06 | Promotions | Pass | Mixed | Valid code applied once. Wrong, expired, short and over-cap uses denied. Shortening warned that COVE would be removed and required review. No guest code editor. |
| H07 | Guest profiles and duplicates | Logic verified | API | Duplicate required an explicit choice. SAMPLE-060 and 061 shared one guest. SAMPLE-062 stayed separate. |
| H08 | Contact corrections and notes | Logic verified | Mixed | Booking and profile edits stayed independent. Guest and booking notes had separate targets. Calendar-only staff saw no test name, email or internal note. |
| H09 | Communication history | Logic verified | Mixed | SAMPLE-063 had a skipped confirmation, one intentional resend, one material update and one cancellation. Contact correction and balance payment added no confirmation. |
| H10 | Templates and schedules | Blocked | Browser | Mock preview, test-send, pause and scheduler checks passed. Real controlled delivery, provider history and hosted schedule not demonstrated. |
| H11 | Reports and export | Pass | Mixed | Payment-date filters for Suite, Website and Confirmed returned 22 records and ₱118,700 in both UI and API before cleanup. CSV contained no tested contact, note or receipt markers. Separate export regression covered refunds and cancellations. |
| H12 | Activity history | Partial | UI | Global showed booking references and Manila timestamps without tested names, email or receipt markers. The local staff activity adapter returns empty rows, preventing actor and personal history verification. SQL matched all 16 edits and 14 payment actions to test staff identities. |
| H13 | Legacy relocation list | Partial | Browser | No migrated cases on the main property. Separate seeded browser and SQL tests identified affected cottages without writing. Replacement selection and save were not demonstrated. |
| I01 | Sign in and out | Partial | UI | Protected route and Back after confirmed sign-out both led to login with no booking rows. Dashboard and navigation passed. Local Auth substitutes a valid identity and cannot establish invalid-password behavior. |
| I02 | Staff and permissions | Partial | Mixed | Reservations and calendar-only role checks passed, including direct routes, redaction and a denied save. Disposable membership was provisioned in the fixture. Team invitation and hosted account creation unverified. |
| I03 | Revoke during editing | Pass | Mixed | Open-draft revocation passed. Switching the disposable employee to calendar only produced HTTP 403 on a stale edit and preserved the party size. Role restored. |
| I04 | Recover a password | Blocked | Browser | Recovery form rejected an invalid code and accepted a simulated reset. Real SMTP, code reuse and new-password authentication need a disposable Auth account and inbox. |
| I05 | Concurrent staff edits | Pass | Mixed | Browser stale-editor scenario passed. Two edits against one booking version produced a refresh warning on the second and retained the first. |
| I06 | Offline and interrupted save | Pass | Browser | Offline draft, resynchronization, slow repeated Save and lost-response recovery passed. No duplicate persisted. |
| I07 | Continuity rehearsal | Logic verified | Mixed | Manifest privacy, maintenance permissions, website 503, rejected staff writes and reopening passed in the disposable API fixture. Staff browser also rendered the restricted list. |
| I08 | Phone, keyboard and touch | Pass | UI | Full guest flow at 320 px and desktop, extension at 390 px, touch emulation at 375 px and 125% root font test. Keyboard focus stayed inside and returned after dismissal. No page overflow observed at measured steps. |
| I09 | Cleanup and retest | Pass | Mixed | Cancelled the remaining 66 open stays, retained audit entries and made no cleanup refunds. Zero active stays, payment holds or closures. Calendar and reports rechecked. All test data isolated to disposable fixtures. |
| J01 | True simultaneous writes | Pass | Controlled | Simultaneous extension and checkout had one winner. Lost responses and duplicate submissions produced one credit. |
| J02 | Late receipt and database deadline | Pass | Controlled | PostgreSQL deadline and late receipt tests passed. Resale held, late payment entered review, unauthorized resolution failed and admin resolution succeeded. |
| J03 | Deterministic rules and browser regression | Fail | Controlled | Functional suites passed after isolating the occupied port. The unchanged performance benchmark failed twice. See finding 2. |
| J04 | Provider and operational readiness | Blocked | Staging | No independent evidence for live-provider event authentication, settlement, refunds, delivery callbacks or hosted restore drills. Local cold restore passed. |

## Disposable booking log

Main shared fixture before cleanup. Amounts are Philippine pesos. Status is the stored booking status, so a checked-out stay can still say confirmed. Dates and amounts are the final saved values before cleanup. Test references are local to each disposable property. Independent regression suites use separate fixtures.

| Reference | Start | End | Source | State | Total | Request history |
|---|---|---|---|---|---:|---|
| SAMPLE-029 | 2026-12-26 | 2026-12-28 | staff | confirmed | 8,000.00 | approved, withdrawn |
| SAMPLE-030 | 2026-12-26 | 2026-12-27 | staff | no_show | 6,000.00 | — |
| SAMPLE-032 | 2026-12-26 | 2026-12-28 | staff | confirmed | 8,000.00 | approved, withdrawn, expired |
| SAMPLE-033 | 2026-12-26 | 2026-12-27 | staff | confirmed | 4,000.00 | — |
| SAMPLE-085 | 2026-12-26 | 2026-12-27 | staff | confirmed | 7,000.00 | — |
| WEB-6DC6711D3402CD999297 | 2026-12-28 | 2026-12-29 | website | cancelled | 4,000.00 | approved |
| SAMPLE-074 | 2027-01-05 | 2027-01-07 | staff | pending | 8,400.00 | — |
| SAMPLE-086 | 2027-01-09 | 2027-01-11 | staff | pending | 8,000.00 | — |
| SAMPLE-088 | 2027-01-10 | 2027-01-13 | staff | pending | 12,000.00 | — |
| SAMPLE-087 | 2027-01-12 | 2027-01-14 | staff | pending | 8,000.00 | — |
| WEB-66B7F1B3B7780B624A94 | 2027-01-15 | 2027-01-18 | website | confirmed | 12,000.00 | approved, withdrawn |
| WEB-E256FCDE43CF2B175464 | 2027-01-19 | 2027-01-22 | website | confirmed | 12,000.00 | approved, withdrawn |
| WEB-085AE3EB5B387C38EC9B | 2027-01-22 | 2027-01-23 | website | confirmed | 4,000.00 | — |
| WEB-A22EAC14328F58C29577 | 2027-01-23 | 2027-01-26 | website | confirmed | 12,000.00 | approved, withdrawn |
| WEB-587CDDB6B7ADCDBC31ED | 2027-01-25 | 2027-01-26 | website | expired | 4,000.00 | — |
| WEB-6F22DAA461C439BE087F | 2027-01-27 | 2027-01-29 | website | confirmed | 8,000.00 | expired |
| WEB-162F13D82CF8DCE47BE8 | 2027-02-01 | 2027-02-02 | website | expired | 4,000.00 | — |
| WEB-FA9C7D68E8F2A8E1F903 | 2027-02-03 | 2027-02-05 | website | confirmed | 8,000.00 | — |
| WEB-CEBCC81CADFF8E3C25A2 | 2027-02-07 | 2027-02-09 | website | confirmed | 16,000.00 | approved |
| WEB-15A9923C5B61A1A7363F | 2027-02-10 | 2027-02-12 | website | confirmed | 16,000.00 | approved |
| WEB-650620B4D3F8849C1300 | 2027-02-13 | 2027-02-14 | website | confirmed | 4,000.00 | approved |
| WEB-F3233CB913179073BA10 | 2027-02-14 | 2027-02-15 | website | confirmed | 8,000.00 | pending |
| WEB-EBD1E36BC5EBC78E861C | 2027-02-16 | 2027-02-17 | website | confirmed | 6,000.00 | approved, withdrawn |
| WEB-EDA975F9E1B7F7995559 | 2027-02-18 | 2027-02-19 | website | confirmed | 4,000.00 | approved, approved |
| WEB-D387292498AC96682E29 | 2027-02-24 | 2027-02-26 | website | confirmed | 8,000.00 | approved, approved |
| WEB-E7FE2304DDB4D087AF3D | 2027-02-27 | 2027-03-02 | website | confirmed | 12,000.00 | approved |
| WEB-79C2550473CFA5B8ABD7 | 2027-03-03 | 2027-03-07 | website | confirmed | 16,000.00 | pending |
| WEB-A2902913913B2585724A | 2027-03-10 | 2027-03-12 | website | confirmed | 8,000.00 | — |
| WEB-07DD3E57E5CEAA5AC759 | 2027-03-16 | 2027-03-18 | website | confirmed | 8,000.00 | withdrawn |
| WEB-EBBE0A2D60C428B13F11 | 2027-03-20 | 2027-03-22 | website | confirmed | 8,000.00 | approved |
| WEB-17BF5009F239F84BB734 | 2027-03-24 | 2027-03-27 | website | confirmed | 12,000.00 | approved |
| WEB-59D3380D5B5598416ED6 | 2027-03-28 | 2027-03-30 | website | confirmed | 8,000.00 | withdrawn |
| WEB-4E7B18C2C8E9FFF52E36 | 2027-03-30 | 2027-03-31 | website | cancelled | 4,000.00 | — |
| WEB-5CF6E0AC5333C265EB3A | 2027-04-05 | 2027-04-07 | website | confirmed | 8,000.00 | declined |
| WEB-3876C2AFAA6DC7F977AB | 2027-04-09 | 2027-04-11 | website | cancelled | 8,000.00 | approved |
| SAMPLE-025 | 2027-04-15 | 2027-04-17 | staff | confirmed | 8,000.00 | — |
| SAMPLE-026 | 2027-04-18 | 2027-04-19 | staff | confirmed | 4,000.00 | — |
| SAMPLE-027 | 2027-04-21 | 2027-04-23 | staff | pending | 8,000.00 | — |
| SAMPLE-028 | 2027-04-21 | 2027-04-23 | staff | pending | 8,000.00 | — |
| SAMPLE-031 | 2027-04-27 | 2027-04-29 | staff | cancelled | 8,000.00 | — |
| WEB-6DB625851DC220824746 | 2027-04-30 | 2027-05-02 | website | confirmed | 8,000.00 | approved, approved, approved, approved, approved, approved |
| WEB-2D5DA3507B7F5C728007 | 2027-05-06 | 2027-05-08 | website | confirmed | 16,400.00 | approved |
| WEB-5F2E7C4CF6F30DD5A077 | 2027-05-06 | 2027-05-08 | website | cancelled | 8,000.00 | — |
| WEB-2355A2FD32281E3B6EE4 | 2027-05-09 | 2027-05-11 | website | confirmed | 8,800.00 | — |
| WEB-20F26ABD495C69BDEC54 | 2027-05-16 | 2027-05-17 | website | cancelled | 4,000.00 | — |
| WEB-719E6FB729BA821BB975 | 2027-05-19 | 2027-05-22 | website | confirmed | 12,800.00 | approved |
| SAMPLE-040 | 2027-05-30 | 2027-06-01 | staff | cancelled | 8,000.00 | — |
| WEB-28716519EAA4C2ED79F7 | 2027-06-04 | 2027-06-04 | website | confirmed | 2,000.00 | pending |
| SAMPLE-042 | 2027-06-08 | 2027-06-09 | staff | pending | 4,000.00 | — |
| SAMPLE-043 | 2027-06-09 | 2027-06-09 | staff | pending | 300.00 | — |
| WEB-29FF53A90E696C3FC5C8 | 2027-06-12 | 2027-06-12 | website | cancelled | 2,000.00 | — |
| WEB-4336F818AE514FF7CFFF | 2027-06-12 | 2027-06-12 | website | cancelled | 2,000.00 | — |
| WEB-53FE9A1C7ED8F7FAF1FF | 2027-06-12 | 2027-06-14 | website | cancelled | 8,000.00 | — |
| WEB-D564BC3704E84D654880 | 2027-06-12 | 2027-06-12 | website | cancelled | 2,000.00 | — |
| SAMPLE-045 | 2027-06-14 | 2027-06-14 | staff | pending | 900.00 | — |
| SAMPLE-049 | 2027-06-14 | 2027-06-15 | staff | pending | 600.00 | — |
| WEB-5B592B6981C950B4220F | 2027-06-19 | 2027-06-21 | website | confirmed | 8,000.00 | withdrawn |
| WEB-E76F10ACDAACCFC5F3D0 | 2027-06-24 | 2027-06-26 | website | cancelled | 8,000.00 | — |
| WEB-59A0982B63CD7668B492 | 2027-06-28 | 2027-06-30 | website | confirmed | 8,000.00 | withdrawn |
| WEB-BD17488914B473CBA5D9 | 2027-06-30 | 2027-07-02 | website | cancelled | 8,000.00 | — |
| SAMPLE-054 | 2027-07-04 | 2027-07-06 | staff | cancelled | 18,000.00 | — |
| SAMPLE-055 | 2027-07-04 | 2027-07-06 | staff | cancelled | 8,000.00 | — |
| WEB-1A06E84B35C0D188BCD3 | 2027-07-07 | 2027-07-09 | website | confirmed | 8,000.00 | withdrawn |
| SAMPLE-057 | 2027-07-12 | 2027-07-14 | staff | pending | 8,000.00 | — |
| SAMPLE-059 | 2027-07-13 | 2027-07-16 | staff | pending | 12,000.00 | — |
| SAMPLE-058 | 2027-07-15 | 2027-07-17 | staff | pending | 8,000.00 | — |
| SAMPLE-060 | 2027-07-19 | 2027-07-21 | staff | pending | 8,000.00 | — |
| SAMPLE-061 | 2027-07-22 | 2027-07-24 | staff | pending | 8,000.00 | — |
| SAMPLE-062 | 2027-07-24 | 2027-07-26 | staff | pending | 8,000.00 | — |
| SAMPLE-063 | 2027-07-28 | 2027-07-31 | staff | cancelled | 12,000.00 | — |
| SAMPLE-064 | 2027-08-01 | 2027-08-03 | staff | cancelled | 18,000.00 | — |
| WEB-B20BEB2D73CBBA92F475 | 2027-08-05 | 2027-08-07 | website | confirmed | 8,000.00 | — |
| WEB-321ADCCE2A4BF520A624 | 2027-08-10 | 2027-08-12 | website | confirmed | 9,800.00 | — |
| WEB-725E60514D85BAF4C7C4 | 2027-08-14 | 2027-08-16 | website | confirmed | 8,000.00 | — |
| WEB-231CEC88B38FE7781E64 | 2027-08-18 | 2027-08-20 | website | confirmed | 9,800.00 | — |
| WEB-42B51517DF7DBB0B373B | 2027-08-24 | 2027-08-26 | website | confirmed | 8,000.00 | — |
| WEB-EDBB4D322E6C8BD2B6DC | 2027-08-26 | 2027-08-26 | website | confirmed | 2,000.00 | withdrawn |
| SAMPLE-073 | 2027-08-30 | 2027-09-01 | staff | pending | 7,000.00 | — |
| WEB-562101A4E9603282AE71 | 2027-09-11 | 2027-09-13 | website | confirmed | 16,000.00 | approved, approved, approved |
| WEB-B04C064A38F7DA91EFFC | 2027-09-14 | 2027-09-15 | website | confirmed | 8,000.00 | withdrawn |
| WEB-3D8F70C1D0F411E12383 | 2027-09-17 | 2027-09-18 | website | confirmed | 4,000.00 | approved, approved, approved, withdrawn |
| WEB-0BA5C4C2DC1920D31566 | 2027-09-24 | 2027-09-26 | website | confirmed | 8,000.00 | approved, approved, approved, approved, approved, approved, approved |
| WEB-2F84349BAC0215089E0B | 2027-10-02 | 2027-10-05 | website | confirmed | 12,000.00 | approved |
| WEB-04FF8B5DECAFA531BABF | 2027-10-07 | 2027-10-11 | website | confirmed | 16,000.00 | pending |
| WEB-E928FD1E2378CBC73786 | 2027-10-12 | 2027-10-15 | website | confirmed | 12,000.00 | approved, approved |
| WEB-8BAA92C2387881B0D99F | 2027-10-17 | 2027-10-20 | website | confirmed | 12,800.00 | approved, withdrawn |
| WEB-26FC5C6B9C51D434ED4D | 2027-10-19 | 2027-10-20 | website | cancelled | 4,000.00 | — |
| WEB-64981216B47E115CF3AB | 2027-10-23 | 2027-10-25 | website | cancelled | 8,000.00 | approved, declined |
| SAMPLE-089 | 2027-11-01 | 2027-11-03 | staff | confirmed | 8,000.00 | — |
| SAMPLE-090 | 2027-11-05 | 2027-11-06 | staff | confirmed | 4,000.00 | — |
| SAMPLE-091 | 2027-11-09 | 2027-11-10 | staff | pending | 4,000.00 | — |
| WEB-1FE1BBFA68A1A9EFF488 | 2027-11-18 | 2027-11-20 | website | confirmed | 16,400.00 | approved |
| WEB-EA24D67D62793FDCE12B | 2027-11-18 | 2027-11-20 | website | cancelled | 8,000.00 | — |

The secondary employee-permission fixture created SAMPLE-001 and cancelled it after role restoration.
