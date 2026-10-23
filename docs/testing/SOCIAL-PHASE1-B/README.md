# Social B verification scope

Historical checkpoint below. Current truthful verification provenance and the later SOCIAL-05 correction are in [../SOCIAL-REVIEW/VERIFICATION.md](../SOCIAL-REVIEW/VERIFICATION.md). The earlier failed/pending full-run wording below is superseded by that recorded completed result.

Status: draft, not accepted for release. Messages are not implemented.

Same saved cloud workspace, Node 22.23.4. Recovered source checkpoints: affa456, c8f07ca, c3d5f43, ab65318, d2539aa, b0b07e7. Draft PR32 contains Part A; draft PR33 contains Part B and depends on PR32.

Twelve focused offline tests pass across social-phase1.test.mjs and social-community.test.mjs. They cover roles/session requirements, both-way blocks, follower visibility, image ownership/order/version conflicts, posting limits, reports, threaded-comment isolation, settings/notification preferences, personal exports, WebP/WebM metadata removal, ffprobe video decode, signed webhook tampering/replay, Story duration/shape validation, and Story expiry.

Latest type-check, scoped lint and production build pass. Lint has five image-element warnings. Full cloud verification completed: 3,822 passed, 2 failed, 23 skipped. The missing migration-journal registration was fixed; all 24 tests in the migration/broadcast rerun pass. The broadcast timeout assertion failed only under full-suite load. No complete-suite green result is claimed. The previous default-limit run timed out after 600 seconds.

Browser checks pass at widths 360, 390, 430, 768, 1024, 1440 and 1920 with no horizontal overflow or page errors. Captures cover notifications, comments, settings, onboarding, Story creation and Story-view error state at 390/1440/1920. They use controlled API responses: empty lists, an existing owner-name session, and an unavailable Story. They do not demonstrate real media playback, populated threads, provider account controls, or complete Figma parity. An actual unauthenticated API call returned 401.

Blocked acceptance:

- Approved Figma SVG download returned HTTP403. Navigation symbols remain provisional; no visual completion claim.
- Local presence-only inspection found no MUX_TOKEN_ID, MUX_TOKEN_SECRET, MUX_SIGNING_KEY_ID, MUX_SIGNING_PRIVATE_KEY, TNGO_MEDIA_SOURCE_SIGNING_SECRET or CLERK_WEBHOOK_SECRET. Values were never printed. Mux ingestion/playback and authenticated deletion cannot be accepted in this local environment. Webhook registration and private Images/R2 acceptance remain unverified.
- The latest profile links were added after these B captures; type-check/lint/build cover them. Profile setup now opens onboarding and the owner profile links to Settings.

No production database, provider uploads, deployment, workflows, library publication, main or integration pushes were performed. All source and browser execution was cloud-only.
