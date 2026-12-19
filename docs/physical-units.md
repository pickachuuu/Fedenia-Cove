# Physical units in Operations

The shared Supabase demo and the temporary workspace use the same assignment code in `supabase/functions/_shared/demo/physical.ts`. The guest preview reads aggregate availability for the listed demo spaces through `guest-availability`. It cannot view unit names or guest records. The editable example numbers require resort verification.

## Staff workflow

- In Spaces, open the unit count to see each name, current use, overnight availability and next commitment. Admins can rename units and archive or restore them. An occupied room or a future commitment prevents archival. Rates, photos and occupancy limits belong to the type.
- A reservation for two Pearl Garden Rooms has two lines, each with a stable ID and a different physical unit. Staff can pick rooms at creation or accept automatic assignments. Manual selections stay fixed during automatic allocation. Change room in the booking details requires edit access, a vacant same-type unit and a reason. It preserves charges, credits and communications.
- In Day and Week, expand a type or filter to a named unit. Colors describe booking status. Use Day for exact hours. Block one or more named units under Spaces for full days or a timed interval. Each can reopen independently.
- Use one room throughout the stay and one check-in and checkout across the booking. A check-in rechecks each room for occupancy and cleaning. Staff cannot move a checked-in guest. Escalate an emergency move to the resort manager. This release has no in-stay transfer workflow.

## Availability and integrity

Use Manila civil minutes and half-open intervals. Protect the recorded cleaning buffer. A stay ending at noon with 30 minutes of cleaning frees the unit at 12:30. A guest who has yet to check out prevents another check-in. Scheduled availability does not certify housekeeping readiness.

Pending and confirmed stays consume inventory. Cancellation, expiry or no-show frees it while retaining the prior assignment. An entire-resort booking excludes competing reservations across types. A maintenance closure counts until its effective end. Early release keeps the original period and release metadata.

Automatic allocation prefers adjacent commitments. Daily free counts alone cannot guarantee continuity. If Room 201 is free only Monday and Room 202 only Tuesday, neither qualifies for both nights. On creation, staff with edit access can review one proposed relocation of an unlocked future stay. The server recalculates it and saves both reservations under one workspace revision. More complex changes require manual review. A stale revision requires a refresh.

## Converting a shared demo

1. Save a private backup of the property revision and all demo records. Check the deployed function version and pending communication count. Retain the previous function for recovery.
2. Run `migrateInventory(rooms, reservations)` on that snapshot. It partitions intervals chronologically, preserves booked lines and splits quantity closures into individual records. Check all assignments with `commitments`. Stop on conflicts, partial conversion or missing types. Keep generated IDs stable by retaining the converted payload. Already converted rooms are left unchanged.
3. Test the existing service-only `save_operations_demo` RPC in a transaction with rollback using the original revision, action `seed`, converted rooms and reservations and an empty events array. Check stale writes fail. Deploy operations-demo with JWT verification. Its setup guard prevents legacy inventory edits during conversion.
4. Compare the current snapshot to the backup. Apply the same payload once under the original revision and verify the full result, guests, payments, photos and unchanged communications. For recovery, freeze edits and reconcile any newer changes before restoring a prior snapshot and matching function. Never overwrite a newer revision.
5. Run `npm test`, `npm run build:operations` and `UI_BROWSERS=chromium,webkit node --test --test-concurrency=1 tests/operations/ui.test.mjs tests/operations/space-photos.test.mjs`.

## Production direction

Use property-scoped tables for types, physical units, booked lines and assignment history. Serialize allocation, closures and holds in the same database transaction and enforce non-overlapping active intervals per unit. Test two simultaneous requests for the last unit, staff versus guest checkout and expired holds before opening live inventory. Keep staff-only reasons and internal IDs out of guest responses. The demo uses a versioned JSON workspace.

Workflow references include [Cloudbeds settings](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/17981431449115-General-System-Settings), [OPERA Cloud room assignment](https://docs.oracle.com/en/industries/hospitality/opera-cloud/26.5/ocsuh/t_front_desk_batch_room_assignment.htm) and [Mews space allocation](https://help.mews.com/s/article/optimize-space-allocation-on-the-timeline). The one-move approval limit and booking-level check-in are Fedenia demo choices.
