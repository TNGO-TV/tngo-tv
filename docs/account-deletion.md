# Account data and 30-day purge

Implemented and verified locally. Real isolated Clerk deletion and the authenticated 390/1440/1920 journey remain unaccepted; no production account is used by this development run.

## Account-bound requests

GET `/api/account/preferences` returns an opaque `scope`. PATCH preferences/unblock, POST `/api/account/profile`, and POST `/api/account/delete` require it in `x-tngo-account-scope`. A changed account returns 409 before reading or mutating data. The browser checks the scope against its current Clerk subject and hides stale account snapshots during account switches. The profile endpoint delegates only name/bio to the existing Social service; it never accepts a role or channel grant.

Account settings use Clerk's native profile/security surface for photo, name, username, email, password and authenticator setup/verification. TNGO does not handle raw passwords or duplicate Clerk's verification protocol. The profile bio uses the existing Social profile record. The Account and Settings layouts follow TNGO TV 07 and TNGO SOCIAL 09; Messages controls stay disabled as explicitly required by the night-run brief.

Notification API booleans: `email`, `follow`, `reply`, `upload`, `course`, `comment`, `hit`, `flip`. The last three are optional on writes from earlier consumers; omitted values preserve existing choices. Comments privacy is `everyone` or `followers`. Account profile privacy is `public` or `private`; an existing Social followers-only profile is preserved when saving other settings. Social preferences are read from the same record, not reset by visiting Account. Migrations 0105/0106 preserve saved account privacy, comments and notification choices when a Social profile is created later.

## Deletion flow

The signed-in user types DELETE in `/account/settings`. The same-origin, account-bound request records a durable deletion request, disables the social profile, revokes organization/channel access and TV devices, and then calls Clerk `users.deleteUser` with the existing server binding. Provider failure leaves the account disabled and the request pending. The authentication boundary rejects raw or anonymised deletion tombstones even with INVITATION_GATE_REMOVED off. A deleted Clerk user is treated as signed out on public pages, rather than trapping the browser on a provider error.

The first request sets `purge_after` to request time + 30 days; retries do not extend it. `runAccountPurgeBatch(db,bucket,deleteClerk)` retries up to ten missing Clerk acknowledgements and processes up to ten due purges. A Clerk 404 acknowledges a previously deleted user, including a lost earlier acknowledgement. No service, cron, production setting, deploy or cleanup workflow is changed here.

The owner can POST `/api/studio/invitations/purge` with their verified browser session and matching Origin. Dot can wire `runAccountPurgeBatch` into the existing approved daily scheduler after review. Keep the existing Clerk server binding; no owner browser session or new scheduler credential is needed for a direct server call.

## Purge coverage and truthful completion

Private Social assets are erased through the existing Social eraser; feedback R2 objects are deleted in batches of at most 1000 before their pointers are removed. A failed external erasure keeps the durable request pending. Supported account-owned records include feedback, preferences, private profiles/verification history, follows, private annotations, playback records, invitation/waitlist/delivery data, devices and per-account rate-limit keys.

The new Academy contract is covered: owned enrolments and their lesson progress, quiz attempts, certificates and reviews; lesson annotations/resume; and the learner's leads. Related rows are selected by the learner's enrolment ID. Another learner's records and the instructor's course stay intact. Tests rehearse foreign-key ordering and export/erasure isolation.

Before claiming completion, the job scans remaining identity columns and JSON/snapshot fields for the account subject/email. Shared publication or immutable commerce/rights/audit pointers are reported as `pendingDomains`; they are not silently removed or treated as erased. For a completed ordinary member purge, the email is cleared, the raw Clerk subject is replaced with a digest tombstone, and `purged_at` is recorded. Tests verify this against every real base migration.

Needs from thread 2: erasure/redaction hooks for shared channel memberships, invitation/audit attribution and creator/brand publication records, preserving other people's rights and assets.

Needs from thread 3: erasure/redaction hooks for instructor-owned courses/shared interactions and any legacy immutable commerce snapshots. Never erase another learner's entitlements. Existing external newsletter/commerce references also remain pending until their owning service acknowledges erasure.

## Export

`/api/account/export` returns a ZIP containing account JSON, account-owned records and the existing Social export. Related Academy records use the same enrolment ownership predicates. Internal credentials, raw provider payloads and private storage/delivery keys are excluded. Large accounts fail explicitly rather than silently truncating above 10,000 rows per table or 20 MB JSON; streaming/batched exports for those accounts remain a limitation.

## Account hardening review candidate

Migration 0240 permits identity-only redaction in reviewed membership, publication attribution and commerce tables. Each exception requires a due deletion acknowledged by Clerk and an internally recorded digest tombstone. Every tenant, relation key, status, content field and financial term must remain unchanged. Normal writes retain the original trigger rules. Instructor names are replaced while shared courses and other learners' entitlements remain intact.

`redactSharedAccountData` handles these local references. External newsletter and commerce erasure uses explicit `AccountErasureHooks` acknowledgements, accepted by the existing purge batch. No provider adapter or acknowledgement is invented: without one the request stays pending. Unrecognized identities in immutable JSON snapshots, rights evidence or other domains also remain pending for their owning service. A digest pointer is pseudonymization, not proof of complete provider erasure. Do not mark these requests complete manually.

The HTTP account download now streams ZIP64 from 256-row reads, including Social data, without the old per-table/20 MiB limits. Cancellation closes the iterator; a mid-stream failure leaves an invalid/incomplete ZIP rather than a successful truncated archive. Reads are sequential and can observe concurrent edits; the download is not an atomic database backup. Internal secret/storage columns remain excluded. Tests independently verify ZIP CRC and content beyond both old limits.
