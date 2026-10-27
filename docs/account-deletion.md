# Account deletion and 30-day purge

Status: **Blocked for full erasure acceptance**. Do not mark T1-D Ready until all personal-data inventories and the isolated Clerk journey pass.

The signed-in account types DELETE at `/account/settings`. A same-origin, verified-account request stores a durable deletion request and disables the social profile, channel access, organization access and TV devices. The server calls Clerk `users.deleteUser` using the existing server binding. If Clerk fails, access stays disabled and the request remains pending for retry. A webhook cannot restore the account. The shared Clerk authentication boundary rejects deleted accounts even when BETA_GATE is off.

The server sets `purge_after` to request time + 30 days. No service, cron, production configuration or workflow is changed by this PR. An owner may inspect overdue `account_deletions` in D1 and POST `/api/studio/beta/purge` with their existing browser session and matching Origin. It processes at most ten due requests. It requires Clerk deletion acknowledgement before private cleanup. Social Mux/R2 assets and private feedback screenshots are erased before deleting their pointers. A failure leaves the durable request pending. Retrying is safe. `purged_at` is deliberately never filled while legacy coverage is incomplete.

Dot must arrange a daily authenticated job using the existing scheduler only after complete purge acceptance. Do not add a separate server cron, cleanup workflow, or production secret from this development thread.

Remaining coverage before enabling that job:
- Thread 3's D1 Academy enrolments, lesson progress, quiz attempts, certificates, notes, bookmarks, annotations and leads.
- Legacy commerce checkout/order snapshots, receipts, creator subscriptions, instructor bookings/mappings, newsletter records, verification audit and any personal data nested in JSON snapshots. Respect referential integrity; do not erase another person's data or claim that pseudonymising an ID erases the snapshot.
- Deletion retries when Clerk is unavailable, including a server-owned retry for an account that can no longer sign in.
- Export completeness for the same inventory, including large accounts (currently refuses truncation above 10,000 rows per table or 20 MB JSON).

The ZIP export contains a JSON document of supported account-owned data and the existing Social export. Secrets, tokens, internal payloads and storage keys are excluded. Unsupported legacy tables remain a release blocker, recorded in the PR.

Notification contract: GET/PATCH `/api/account/preferences`, verified account only. Notifications are booleans `email`, `follow`, `reply`, `upload`, `course`; privacy is `public` or `private`. Thread 4 must check the relevant notification flag before sending push notifications. Thread 5 uses the existing Social settings for feed visibility and blocks; this API updates the same profile privacy and follow/reply settings.
