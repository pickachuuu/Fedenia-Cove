# Continuity drills and activation gates

Use with the [front desk runbook](continuity-runbook.md) and [client draft](continuity-client.md). This is a demo rehearsal. No production or shared service is configured here.

| Area | Local exercise | Before production |
| --- | --- | --- |
| Website | Terminate availability on a cold mobile visit. Show three bundled concept photos, contact link and Retry. Reconnect to live inventory. | Get written approval for fallback content and verify the real contact route. Hosting loss requires the independent page. |
| Staff | Disconnect an editor, attempt a save, reconnect, refresh and submit. Session expiry clears the workspace. | Verify identity expiry, role changes and all auxiliary tools on the deployed portal. Read-only behavior here covers the reservation workspace. |
| Paper | Print the restricted Manila list to an in-memory PDF. Check excluded fields and printed log. | Verify pagination with real room names and printer settings. Rehearse a shift change. Generation audit does not attest to actual printing. |
| Transactions | Race duplicate changes, seal absent attempts, reload committed records and test stale writes. | Deploy the migration first and then compatible Edge handlers and apps. Verify all client versions and reconciliation before accepting payments. |
| Backup | Stop disposable PostgreSQL, archive separately from media and migration samples, restore to a new directory, compare records and files. Reject tampering and incorrect keys. | Provide fresh transaction-consistent exports, independent storage, real media and configuration inventory, managed keys, retention and timed restore. |
| Monitoring | Loopback probes with three failures, escalation, updates, recovery and missed heartbeat. | Fund independent runners, validate real read-only checks and connect both recipients during covered hours. |
| Email | Existing simulated dispatcher, bounded retry and unknown-outcome tests. Admin can expedite an eligible scheduled retry or record a provider check. | Verify sender, webhook and scheduled runner with test recipients. Never automatically resend uncertain confirmations. |
| Maintenance | Admin schedules a Manila window. Availability reports the restriction, staff mutations and guest checkout reject requests. | Exercise notices on all hosts, drain in-flight jobs and verify recovery before reopening. |
| Health | Authenticated admin page shows recorded state, maintenance, delivery history, interrupted saves, manual backup verification and incident history. | Connect independent probe and backup reports through an authenticated ingestion path. Current incident and backup entries are manual. |
| Handoff | Drafts linked above. | Manager rehearsal, budget, signed scope and review. Maya sandbox remains separate. |

## Local verification

Run from a clean local test environment with dependencies, Deno, Playwright and PostgreSQL binaries available. Do not load hosted credentials. Run `npm run test:operations`, `npm run build:website` and `npm exec --workspace=@fedenia/website --offline -- astro check`. The database harness creates disposable socket-only clusters. The HTTP harness uses local test identities. No card provider is needed.

### Backup worker

Run `node tools/continuity/schedule.mjs backup /private/path/backup.json` in the foreground. Set DRILL_ONCE=1 for one pass. Use absolute paths outside the repository. The local JSON object has these fields.

- **key** points to a private file containing 32 random bytes. Keep outside all inputs and the vault. Escrow a second copy separately.
- **vault** is a dedicated empty destination. Rotation removes older matching archives here. Never point at another backup collection.
- **database** is a fresh completed export directory or stopped disposable cluster. The worker packages the supplied directory each hour. It cannot tell whether an upstream export is current.
- **media** contains sample originals and derivatives. **settings** contains a sanitized configuration and migrations copy. Both are archived once per UTC day. Exclude credentials and secrets.

The drill uses memory-bounded tar archives up to 512 MiB, authenticated encryption and readback before rotation. Keep the latest 24 hours, 30 distinct daily and 12 monthly representatives. Monthly, verify decryption and integrity. Quarterly, perform a full isolated restore and time each phase. Production must verify source freshness, object counts, retention and independent key recovery. Archive verification alone cannot prove the recovery targets.

### Monitoring and public status

Start separate foreground processes with `node tools/continuity/schedule.mjs monitor /private/path/checks.json /private/path/state` and the same command with `watchdog` in place of `monitor`. Stop with Ctrl+C. Both poll once per minute. In production the watchdog needs a separate failure domain.

Use a local JSON object with **backup** pointing to the vault's verified.json. Each of **website**, **portal**, **auth**, **database**, **availability**, **checkout**, **photos** and **email** uses an object like `{"url":"http://127.0.0.1:8000/ready","status":200,"contains":"ready"}`. Supply local fixture routes with content checks specific to each service. The monitor issues GETs only and rejects redirects and non-loopback targets. Do not use booking creation, payment or email sends for probes. The public demo status probe is `/functions/v1/guest-availability?health=1`. It reports recorded status and the schedule without staff or guest data.

Inspect private alerts.jsonl for simulated recipients, incident IDs and escalation. A failure persists for three probes before alerting. Two successes recover. Escalation occurs after 15 minutes and updates every 30. A backup heartbeat older than 65 minutes fails. Missing monitor heartbeats fail after 150 seconds plus the watchdog threshold. For the independent static rehearsal serve **only** tools/continuity/status.html and a copy of status.json in a separate public directory. Republish on each change. Never publish the worker state directory. The page stops trusting a snapshot after 150 seconds. Arrange the separate domain, real resort phone, publication job and independent access before launch.

## Disaster recovery

1. Record an incident and freeze incoming writes. Preserve the original system and evidence. Isolate the restore destination from public traffic, third-party delivery, webhooks and scheduled jobs.
2. Identify the last verified clean point, record the expected gap and retrieve the matching key separately. Restore the database into a fresh compatible environment. Restore objects and configuration independently. Keep secrets outside archives and provision fresh credentials through the approved secret store.
3. Compare schema versions, permissions, inventory, blocked units, assignments, reservation counts and references, receipts, balances, outstanding requests, delivery claims, object counts and checksums. Compare with independent receipts and paper records. Stop and select an earlier recovery point if integrity fails.
4. Run isolated read/write, permission, duplicate submission and payment reconciliation tests. Quarantine queued messages and verify provider history before re-enabling dispatch. Never restore two writable primaries.
5. Obtain the incident lead and manager's approval. Cut over once, verify both channels, reconcile intervening activity and monitor. If checks fail, pause traffic again and retain both histories for comparison. Record actual loss window, elapsed time, remaining risks and preventive actions in System health.
