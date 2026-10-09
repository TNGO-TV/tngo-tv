# Connected private booking checkpoint — incomplete acceptance

## Verified result

The fixed replacement UUID was authenticated throughout the successful phase. The unchanged protected API credential loader was used without creating or exporting credentials. Actual shared application handlers, controlled synthetic Clerk ingress, a reviewed native mapping, a durable SQLite database, and genuine fixed-copy JSON2 were used. This is controlled application identity evidence, not an external Clerk login or production rollout.

The reservation operation `booking_op_6d25eff4f41e863714eea34b29b4fea6133924bc28af5bde36d812cf42de2a99` reached `confirmed`, version 5, with native event **3** and booking `instructor_d77448a92a0102c7970a5d04d35648717009a1427b254462e1bccf887a3c7722`. The booked interval was **2026-10-12 10:00–11:00 UTC**. Customer and instructor histories agreed after closing and reopening SQLite. Native availability removed that occupied interval. Replaying the original selection returned the same operation, version and booking.

The cancellation operation `booking_op_ce4c5ad8c2b5003d001271f0a57b3695c1d435083b207bffd32c910d8622e575` remains **outcome_unknown**, version 3. The native action returned HTTP 422 `NATIVE_BOOKING_SOURCE_CHANGED` at its exact revision comparison. Its frozen request contains `nativeRevision=2026-10-09T01:46:37.000Z`. No cancellation receipt was recovered and cancellation/restored capacity were not proved. The operation and its journal were not rewritten.

## Access limitation and unfinished work

Command's 2026-10-09 06:05:35 UTC recovery call to `ir.config_parameter/get_param` returned HTTP 404. A distinct previously working `search_read` and a public root GET also returned HTTP 404 at 06:07:25 UTC. There was no redirect. Current copy UUID, activation and expiry cannot be verified; **404 does not establish the cause or prove expiry**. All further native calls and mutations stopped. No replacement copy was requested.

Fixture restoration is **pending**, because the existing copy cannot be accessed. Last prepared state: type 1 active, unpublished, timezone UTC, max_bookings 1; resource 1 company 1, active, capacity 1, non-shareable. Exact original values to restore only after identity and native outcome recovery are: type 1 `active=false`, `appointment_tz=America/Los_Angeles`, `website_published=false`, `max_bookings=1`; resource 1 `company_id=false` with its original active/capacity/shareability unchanged. Preserve event 1's historical UI evidence and event 3's real booking receipts. Never delete or fabricate an event/receipt to finish the run.

The original Los Angeles appointment compatibility, cancellation, restored capacity, and cleanup are not accepted. Task 5 remains open. The persisted history payload still carries the pre-existing `reservation: not_connected` label; this checkpoint does not claim complete user-facing rollout.

## Native compatibility findings

- Odoo JSON serialization uses `Datetime.to_string`, which formats wall-clock values and omits timezone offsets. Explicit UTC context and a temporary UTC offering setting did not make raw slot output lossless. The reviewed, private read-only helper normalizes aware native instants before returning explicit UTC strings. A day query and the exact 10:00–11:00 UTC query agreed before reservation. The current helper still restricts the fixture to UTC; non-UTC offering acceptance remains unverified.
- The successful native resource-booking form has no organizer. The reviewed private reservation explicitly sets `user_id=false` and strengthens the matching postcondition. Ownership, exact attendees, capacity checks, native locks and idempotency remain intact.
- Native revision precision remains an unresolved diagnosis. The pinned ORM assigns `write_date` from `env.cr.now()`, while JSON serialization omits fractional seconds; the cancellation action compares millisecond revisions. This supports a precision-loss hypothesis, but event 3's exact native fractional revision was not recovered before access failed. A concurrent change cannot be excluded. Do not round or remove the optimistic-concurrency check. First recover the exact event, both receipts, and its precise revision through a reviewed read-only path when the same UUID is accessible.

## Retained evidence and checks

`connected-paced-v2.json` is the successful reservation/history/replay and failed cancellation receipt. `connected-organizer.sqlite` is the current durable database; `persisted-recovery.json` records its exact operation states and integrity. Five earlier failed databases and their unknown operations remain byte-identical to their original receipts, verified by `prior-database-integrity.json`. Intermediate API errors, installation artifacts and scripts are retained in the VPS backup; the evidence manifest records their hashes. The source commit excludes SQLite binaries and generated caches.

Final focused checks: **35 JavaScript tests and 12 Python tests passed**; changed-file lint and source whitespace checks passed. Nonincremental TypeScript reports only the inherited missing `lib/server/creator-posting-bridge` import in the Commerce-owned route. No stub or unrelated route change was made; Command must check the merged revision. This is not a broad-suite or complete native acceptance claim.

Two automatic-review rejections were respected: bulk replacement from Git was replaced by exact reversal of our own edits, and accepting stale action hashes was rejected. Earlier databases were preserved and fresh current-hash acceptance databases used instead. The rate-limited current-hash operation was subsequently reconciled in its own retained database with paced calls; no blind mutation retry or old-hash acceptance was introduced.
