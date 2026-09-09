# Private course moderation and upload-abuse controls

## Implemented milestone

Continues fc72ad4 and retains the subsequent creator-pricing work. Migration 0030 adds persistent screening evidence and atomic rate counters. Existing D1, R2, Stripe test-only mode, human review and course-publication controls are preserved.

Every processed trailer or lesson video enters quarantine. Its screening record binds the upload ID, immutable media asset ID, immutable Stream UID and the upload version at quarantine. The persisted job reference identifies this local screening job; the provider reference is the Stream video UID, not a fictional external content-moderation job. The upload metadata hash is not a hash of the actual video bytes. Replacement files receive independent upload/asset/provider identities and new screening records; no approval is inherited from their course or lesson destination.

The authorized Stream adapter checks video identity, upload metadata, encode readiness and signed-delivery requirements. Findings accumulate across up to three attempts. A successful technical check sets **Manual content review required**. It never sets an automated content-safe verdict. Identity/privacy/processing mismatches become **Blocked**. Provider request failures become **Retry scheduled**, then **Retry limit reached** after three attempts. Those files remain quarantined and cannot be approved for attachment.

Owners see rights ownership, music declarations, findings and job references. Approval requires the current media and screening revisions, explicit confirmation that the complete video and rights were manually reviewed, and notes. The decision is written atomically against the exact screened media version. A rejection can terminate an in-progress check; late provider results cannot change that decision. Final decisions and screening identity are immutable. Attachment and public playback additionally require the matching approved screening decision. Course approval/publication remain separate owner actions.

Existing pre-migration manually reviewed records retain their recorded decisions with an explicit legacy-manual-evidence finding; they are not described as automatically screened. No account reset or old media deletion occurs.

## Limits and recovery

All limits use server-side verified identity or stored upload/destination IDs, not client identity headers or IP claims.

| Operation | Enforced limit |
| --- | --- |
| New video reservations | 5 active transfers per account; 20 reservations per account per rolling day |
| Repeat files for one course trailer or lesson | 5 reservations per destination per rolling day, shared across accounts |
| Reservation API requests, including repeated idempotency keys | 30 per verified account per 10-minute window |
| Processing, preview, screening, review and attachment actions | 30 per account per minute and 6 per upload per minute |
| Course covers | 10 upload requests per account per hour and 5 per course per day |
| Recovery | At most one Academy pass per minute, up to 3 processing reads and 3 screening jobs per pass |
| Screening | At most 3 attempts; exponential retry delays of 60 then 120 seconds; 120-second job lease |

Reservation caps run in database triggers inside the asset/reservation transaction; excess attempts roll back before any provider upload is created. A matching existing idempotency key can resume its original transfer without another reservation. Changed request metadata is rejected. Fixed-window request counters use a conditional atomic D1 upsert. Rejected excess calls return HTTP 429. These controls do not establish bot-proof registration, payment verification or identity proof.

The existing authenticated media recovery routes run due screenings. Concurrent workers claim jobs atomically. Lost leases consume an attempt; a lost third lease terminates as failed. Final decisions exclude jobs from recovery. Abandoned provisioning/uploading rows expire one day after their upload URL expiry, freeing active slots while retaining evidence. Ambiguous provider creation is never automatically retried, and this cleanup does not claim to delete a remote Stream object.

## Missing connection and provider evidence

Hosted environment revision 12 contains Cloudflare Stream account/API/customer settings, but no content-classification provider credentials or adapter. No automated video-content moderation API, classifier job protocol or signed result callback is connected. To automate content screening, connect an authorized provider that can inspect the private video, return version-bound findings (including timestamps/categories where applicable), and expose an authenticated result/retry contract. Provider access, data retention and decision policy must be explicitly configured. This implementation deliberately does not send videos to an unapproved third party.

The new workflow tests use simulated Stream responses and real migrated SQLite SQL with a D1-compatible test wrapper. They are not live Stream or live moderation verification. Covers retain their existing private upload and course-owner review workflow; they receive request limits here, not an automated image classifier.

## Demonstrated cases

- Rejected original → independent replacement quarantine → approval denied before checks → explicit owner decision → draft attachment; original decision unchanged.
- Provider outage → retry wait → early retry denied → third failure terminal; no attachment allowed.
- Due recovery succeeds after a transient outage; an exhausted lost lease becomes failed.
- Privacy mismatch blocks approval; late results cannot overwrite an owner rejection.
- Wrong-course access and non-owner/stale decisions are denied.
- Concurrent request limit enforcement, active-reservation rollback, idempotent resume, rolling-day account caps and cross-account destination caps.

## Release status

This milestone is implemented and verified locally. Production remains the existing public version until a validated release is made. The current branch also contains the deferred Clerk cutover: without hosted Clerk configuration, its sign-in/sign-up page shows registration unavailable. Publishing the whole branch now would change public account entry before that cutover is ready. No signup walkthrough is required to keep building this backend, and no live activation or account deletion has been attempted.

### Verification recorded 9 September 2026

`node scripts/cloud-verify.mjs` passed type-check, lint (existing warnings), production build and all 223 tests. Nine new moderation/abuse integration cases passed. Migration 0030 was applied to local simulated D1, and the installed moderation/decision/quota triggers were queried successfully. Local requests without credentials returned 401 for the upload list; a mutation without same-origin evidence returned 403. These are local acceptance checks, not production/provider acceptance. Production environment, database, credentials and release were not changed.
