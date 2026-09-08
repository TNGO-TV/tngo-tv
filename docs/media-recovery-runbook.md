# Media recovery operations

## Release status

Published as Version 55 to the existing TNGO Site through the supported hosting workflow, including migration `drizzle/0026_media_recovery.sql`. On 9 September 2026, the owner separately approved the dedicated hosted/VPS credential and both five-minute timers. Both are active and their first live checks passed. See `docs/release-2026-09-09.md` and `ops/systemd/README.md` for evidence and remaining acceptance limits.

## What the pass does

`lib/server/media-recovery.ts` selects at most five already-submitted Stream processing jobs per invocation. It checks ownership, channel/media attachment, archive/transfer state and private/public approval boundaries. Processing jobs must be at least five minutes since their last state update.

For direct transfers still marked provisioned/transferring, provider-reported received bytes must match the full expected file length before state reconciliation. Recovery cannot upload bytes that remain on a user's device.

Provider identity, exact submission attempt and signed-playback policy must match. No provider edit, allocation, re-encode, publication or syndication call is made. Results are applied through the existing atomic state helper with an additional attempt guard on every write. Withdrawal, abort and replacement attempts during the provider read prevent the old response from mutating playback state.

A D1 lease prevents overlapping passes for five minutes. The runner processes sequentially, starts no further job after three minutes, and each existing provider request has a 15-second timeout. A crashed pass can be reclaimed when its lease expires. A database-level pass failure does not create a successful heartbeat.

Recoverable check failures back off from five minutes to at most one hour. Six consecutive failures stop automatic checks for that provider attempt and require owner review. Identity/policy mismatches and provider-reported encoding failure require review immediately. A new provider identity/attempt is evaluated independently. A valid completion webhook still uses the existing receipt flow.

The health view lists up to 50 current recovery issues. It also counts failed jobs, unconfirmed submissions older than 15 minutes and processing jobs whose creation time is older than 30 minutes. The latter is an age signal, not proof of failure or an exact measurement of time spent encoding. Health never claims that old manual submissions are automatically retried.

## Interfaces

- Owner page: `/studio/processing`, linked from Studio.
- Owner health: `GET /api/studio/media-recovery`.
- Owner manual pass: `POST /api/studio/media-recovery`, requiring same-origin owner authentication.
- Machine pass: `POST /api/internal/media-recovery`.
- Machine health: `GET /api/internal/media-recovery`.

The machine routes require `Authorization: Bearer …` with a dedicated 64-character lowercase hexadecimal `TNGO_MEDIA_RECOVERY_TOKEN`. Missing or malformed hosted configuration denies access. Use a securely generated 32-byte token, kept only in hosted secret settings and the dedicated scheduler's secret manager. Never paste it into task text, shell command arguments or source. It is not a Cloudflare API token and must not be shared with another project.

For a simulated local setup, `.env.example` documents this optional key with no value. Local `.env` files remain ignored. No production credential is needed for `node scripts/cloud-verify.mjs`.

The approved VPS scheduler runs `node scripts/media-recovery.mjs` from this repository (the script itself has no working-directory dependency). Supply the token through the environment. It makes one request to the fixed TNGO origin, refuses redirects and prints only allowlisted counts. Exit 0 means completed or another pass is already running, exit 2 indicates deferred/attention results, and exit 1 indicates invocation failure. A 409 alone is not proof of progress: monitor the completed-pass heartbeat independently.

The active five-minute interval checks up to 60 jobs/hour. This is a conservative launch limit, not a capacity commitment. Increase it only after measuring queue age, provider API limits and Worker execution behavior. Apply scheduler concurrency limits in addition to the D1 lease. Use an external monitor to evaluate the authenticated health response: `never_run` or a heartbeat older than 15 minutes requires attention once the schedule is intended to be active.

Do not configure a timer in another project's service. Scheduling and credential activation were separately approved and completed using dedicated TNGO user services. These are bounded scheduled processes.

## Failure handling

- **Incomplete transfer:** resume the original file from its device. Do not create a second upload merely because the page closed.
- **Provider unavailable:** inspect the connection and recovery backoff. Do not create a replacement encode without checking the existing attempt.
- **Identity/policy mismatch:** stop and review the provider asset and access configuration. Recovery deliberately does not repair access settings itself.
- **Provider encoding error:** inspect the source and existing manual retry flow in media intake. Replacement encoding can incur charges and requires applicable authority.
- **Unconfirmed submission:** use the existing reconciliation/submission investigation flow to resolve the provider identity. The automatic pass does not guess whether a paid allocation succeeded.
- **Attention after repeated failures:** inspect the upload using media intake or Channel Studio and use its existing per-job status check. Successful manual recovery/webhooks can finish it. The automatic pass does not clear a review stop simply because time passed.
- **Stale heartbeat:** inspect the dedicated scheduler and its last exit status, hosted credential, application response and D1 availability. Do not use processing totals alone to claim the scheduler is healthy.

To disable automation, stop the dedicated schedule and remove/rotate its hosted recovery token. Preserve the new tables; rolling back application code does not require deleting recovery history. Existing webhooks and manual upload controls remain the fallback.

## Acceptance before live activation is called complete

Run the full cloud verifier. After the separately authorized release, test one approved private completed upload while withholding its completion notification, invoke recovery and verify the correct asset becomes ready without publication. Check unauthorized requests, inspect one safe health response, then deliberately stop the schedule and verify the stale-heartbeat alert reaches the named operator. Verify retry and rollback procedures. Live behavior, alert delivery and scheduler uptime are not established by unit tests.
