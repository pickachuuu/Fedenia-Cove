# Booking fixes and retest

27 December 2026 · Manila · Local working tree based on 6c9056c

This follow-up covers the five findings in the [26 December report](manual-test-results-2026-12-26.md), related booking flows and the automated suites. The original 96-case checklist includes manual and hosted steps that were not repeated in full.

## Findings

| Finding | Verification |
|---|---|
| G07 · Calendar from a direct link | Both the direct link and Register search opened 11–17 January 2027 and displayed the selected Suite stay starting on the 15th. A regression also switches back to Register and repeats the jump. |
| J03 · Weekly availability | The benchmark now books cottages with their day rates and hours. It asserts zero overnight availability for timed-only rows and two available units for overnight rows on all seven days. |
| Guest count | Browser checks displayed “1 guest” and “3 guests” on submitted requests. |
| Payment history | Staff history distinguished the initial simulated website payment and the simulated change payment. The original two receipts totaled ₱6,000. A separate browser test puts a desk payment and both simulated receipts at the same instant. |
| Interrupted payment | Going offline produced reconnect and refresh instructions. Refresh preserved the hold deadline and receipts. Retrying succeeded once. |

![Direct link opened the selected January stay on its calendar week](calendar-retest-2026-12-27.png)

## Booking rehearsal

Used a disposable PostgreSQL database, local Edge handlers, test staff identities, simulated payments and a captured inbox. The website fixture used an alternate loopback port because an existing preview occupied port 4695.

- Booked the last Suite for 15–17 January. Declining payment left the other guest unable to take the hold. After refresh, a ₱4,000 deposit confirmed the stay. Extending to 18 January blocked both maintenance and competing checkout. Withdrawal reopened the night. Retrying after interruption kept the same reference, raised the total to ₱12,000 and added exactly ₱2,000 in credit.
- Exercised day visits, mixed checkout, cleaning boundaries and a timed stay crossing midnight. A rival day booking prevented a mixed checkout from taking its overnight room. A 30-minute cleaning buffer after noon rejected 12:15 and allowed 12:30.
- Changed rooms, dates, occupancy and breakfast. A competing booking stopped a combined change and preserved the original ₱8,000 stay. After release, the revised two-room stay saved at ₱16,400. Capacity and add-on limits were enforced.
- Checked both orderings of a checkout and extension race. Duplicate change submissions kept the same hold and deadline. Whole-resort reservations blocked all four types, and a prior single booking or active change hold prevented a whole-resort booking.
- Rechecked staff approval, revised quotes, decline reasons, cancellation and refunds. Duplicate and excessive refunds were rejected. Payment reports showed ₱4,000 collected, ₱4,000 refunded and zero net.
- Checked room reassignment, maintenance release, check-in reversal, desk extension, settlement, checkout and no-show. An actual date change after checkout was denied. A used private link was refused and a mismatched email produced no new message.

These additional checks combine browser actions with direct service calls. The relocation test uses a dedicated legacy overnight cottage booking. The creation tests reserve enough free Guest Room inventory for reassignment and a second booking. These preparations affect disposable test data only.

## Test results

All five original findings passed their retests. Both ten-minute holds expired in real time. Availability for each date went from zero to one. The abandoned checkout expired, and the expired extension left the original 29 January departure and ₱4,000 paid intact. Cleanup left zero open test stays.

| Suite | Passed |
|---|---:|
| Application rules and unit tests | 126 |
| Email and scheduling | 7 |
| Database | 26 |
| API | 14 |
| System | 6 |
| Browser and recovery | 61 |
| **Total across suites** | **240** |

Counts use each runner’s reported tests, including nested tests. These are separate from the manual guide counts. The system suite passed all six together. During the next run a day-visit navigation aborted while Astro detected concurrent changes to SiteHeader and PageTransition. All five website checks passed again in isolation, and the staff system check passed in the combined run. The browser suite passed in Chromium and WebKit where configured.

Operations and website production builds passed, as did Deno checks and Astro diagnostics across 60 files. Weekly availability medians were 11.28 ms at 1,000 reservations, 53.32 ms at 5,000 and 102.72 ms at 10,000 on this machine. The benchmark measures local computation.

To repeat with the default website test port occupied, set `TEST_WEBSITE_PORT` to an unused port, for example `TEST_WEBSITE_PORT=4795 UI_BROWSERS=chromium,webkit npm run test:operations`.

## Remaining coverage

Hosted email delivery and schedules (H10), real password recovery (I04), and provider and operational readiness (J04) remain open. The earlier partial checks for uploaded photos reaching guest pages, staff activity attribution, saving a legacy relocation, invalid credentials and invitations also remain open. This run does not establish production readiness.
