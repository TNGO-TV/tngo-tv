# TNGo video infrastructure build queue

25 September 2026. Source inventory and implementation proposal only. No provider
changed, account purchased, secret inspected, media transferred or deployment
performed. Source paths below are relative to `tngo-odoo-app/`, the local Central
6267137-based integration checkout. Root is separately modifying its Odoo/template
integration; this inventory does not claim those changes have been deployed.

**Progress after inventory:** a Stream-only playback boundary is now implemented
in the isolated candidate's `lib/server/recorded-video-playback.ts` and used by
Academy, preserving its authorization SQL and response contract. All 507 app
tests, type/lint/build checks and template browser checks passed. This completes
only the playback part of build 1; ingest/recovery dispatch, derivative identity,
new providers and hosted acceptance remain outstanding. See the companion
`../testing/HANDOFF-CP-TNGO-ODOO-WORKFLOWS-20260925.md` receipt. No live infrastructure was changed.

**First build:** extract and test a small recorded-video provider boundary while
keeping Cloudflare Stream as the only enabled adapter. Preserve the existing
authorization queries, review identity and state transitions. Then add one
disabled-by-default adapter and an owned-source pilot. A player replacement or
new Odoo course catalogue is not needed for this work.

## Evidence and confidence

* **Verified in source today:** routes, SQL, transport clients, playback clients
  and operation definitions listed below. Their existence is not proof of current
  hosted configuration or successful delivery.
* **Historical evidence only:** `docs/media-recovery-runbook.md` and
  `ops/systemd/README.md` record September 9 activation of dedicated five-minute
  recovery/health timers and a successful empty pass. Their current uptime,
  credentials, queue health and real missed-event recovery were not rechecked.
* **Historical decisions:** workspace-root
  `HANDOFF-TNGO-ODOO-MEDIA-20260925.md` records US → Europe → Asia rollout, portable
  originals and on-demand encoding/event capacity. Its old Odoo connection status
  predates root's subsequent work and must not be treated as current.
* **Provider assessment:** workspace-root `docs/MUX-ASSESSMENT-20260925.md` and
  app `docs/transition/MUX-ASSESSMENT-20260924.md` cover Mux capabilities and costs.
  No prices are recalculated here. Mux's hosted backend is optional; open-source
  players/SDKs do not make it a self-hostable encoder/storage service.
* **Unknown:** current live asset counts/bytes/durations, installed migration
  level, current provider invoices, actual original retention coverage, regional
  performance and tested operating capacity. Source search found no implemented
  Mux, FFmpeg, OvenMediaEngine, B2 or Bunny adapter in `lib/`, `scripts/` or `ops/`.

## What is already implemented

| Path | Existing implementation | Boundary to preserve |
| --- | --- | --- |
| Private original upload | `lib/client/media-upload-pipeline.ts`; `app/api/studio/media-uploads/route.ts`; `[uploadId]/parts/[partNumber]/route.ts`, `complete/route.ts`, `verify-archive/route.ts`; `lib/server/r2-multipart.ts` | Private R2 multipart archive with upload identity, part hashes, object metadata/ETag/generation checks and bounded rehash verification. Incomplete/unverified masters are not ready. |
| Archived-original processing | `app/api/studio/media-processing/[jobId]/submit/route.ts`; `app/api/internal/stream-source/[assetId]/route.ts`; `lib/server/cloudflare-stream.ts` | Rights and verified archive gate an explicit processing submission. Signed source URL serves the exact eligible R2 master to Stream. Attempt identity and reconciliation avoid blindly allocating a replacement. |
| Direct channel uploads | `lib/client/stream-upload-pipeline.ts`; `app/brand-studio/brand-media-uploader.tsx`; `app/api/brand-studio/channels/[slug]/stream-uploads/` | Scoped Stream TUS reservations/transfers, metadata and completion/reconciliation. This path does not independently prove an R2 original exists. |
| Academy video intake | `app/course-studio/course-media-panel.tsx`; `app/api/academy-studio/courses/[courseId]/media/`; `lib/server/academy-media.ts`; `drizzle/0028_academy_media.sql` | Real course/lesson destination; rights declarations; reservation before provider allocation; quarantine, owner review and version-checked attachment. Ready encoding alone grants no publication/access. |
| Technical screening/review | `lib/server/academy-media.ts`; media screening records in `db/schema.ts`; `lib/server/media-review.ts`; `app/api/studio/media-review/` | Exact upload/asset/provider/version identity, manual decision and protected review/attachment. Do not replace these with a vendor readiness/moderation flag. |
| Provider callbacks/recovery | `app/api/webhooks/cloudflare-stream/route.ts`; `lib/server/stream-state.ts`; `lib/server/media-recovery.ts`; `app/api/internal/media-recovery/route.ts` | Verified webhook signature, idempotent receipt, exact attempt guards, bounded recovery/backoff and late-result rejection. Academy has its own bounded recovery in `academy-media.ts`. |
| Academy playback | `app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/playback/route.ts`; parent learner-course route; `lib/server/academy-playback.ts` | Full verified-account/enrollment/entitlement/course/instructor/revision gate before token issuance; exact approved and attached ready asset with signed policy. Trailer authorization is separate from lesson entitlement. |
| Channel public/private playback | `app/api/v1/official-channel-media/[itemId]/playback/route.ts`; `app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts` | Public route checks release/approval/rights/active verified channel; private preview checks scoped Studio access. Both use signed Stream HLS. No public fallback for private failures. |
| General episode playback | `app/api/v1/playback-sessions/route.ts`; `app/api/v1/playback/content/[episodeId]/route.ts` | Separate two-hour hashed session, published/rights/approved-revision/ready-media checks and private R2 byte-range MP4 delivery. It is not the Academy entitlement handler or a general adaptive provider dispatcher. |
| Existing browser players | `app/academy/course-video.tsx`; `app/brand-studio/brand-media-private-preview.tsx`; public Watch/media players | Native HLS or hls.js already exists. Academy requests a manifest on demand and tears down stale players; private Studio validates an exact Cloudflare manifest shape. |
| Live control foundation | `lib/server/broadcast-control.ts`; `lib/domain/broadcast-control.ts`; `app/api/studio/broadcasts/` | Real Cloudflare input/output adapter code, disabled provisioning, explicit prepare/arm/start/stop/reconcile, secret snapshots and operation claims exist. Current destination validation accepts only the implemented YouTube RTMPS form; recorded playout waits for an executor. This is not accepted general Mux/OME/multi-destination service operation. |

The R2 completion route stores an `hls_cmaf` profile proposal with 1080p/720p/480p,
H.264/AAC, WebVTT and thumbnails. That JSON is not an FFmpeg implementation or
evidence that every upload has those actual renditions. Stream performs the
implemented managed encoding.

## Exact gaps to close

1. **Provider representation and immutable identity.** `db/schema.ts` has a single
   `media_assets.video_provider/provider_asset_id` pair and processing-job provider
   fields. Academy upload identity is immutable after assignment, and screening
   records bind the exact provider ID/version. A migration must model multiple
   renditions/providers per stable TNGo asset without overwriting old review
   identity. Keep source object/version/hash and derivative identity separate;
   decide how a reviewed derivative is attached before enabling another provider.

2. **Adapter dispatch.** `academy-media.ts`, `academy-playback.ts`, `stream-state.ts`,
   processing submit/reconcile, recovery SQL and public/private channel playback
   explicitly select/call Cloudflare. Extract narrow provider operations for
   create/inspect/reconcile and playback issuance, but leave authorization and
   allowed state transitions in TNGo. Unknown providers/policies must fail closed.
   The internal signed source route is currently also Stream/job-specific; a new
   ingest adapter cannot simply reuse it for unrelated jobs.

3. **Upload transport and original retention.** Existing TUS client/session shape
   is Stream-specific. A Mux direct-upload destination must use its documented
   upload transport and lifecycle, not be passed to this TUS client by replacing
   the URL. The more portable first pilot is a verified private R2 original plus
   asynchronous provider ingest. Academy currently has no equivalent independent
   original archive path. Design that admission/attachment path before claiming
   portable originals for Academy or enabling open-source processing there.

4. **Mux implementation.** Missing server credentials/signing configuration,
   separate upload/asset/playback-ID storage, signed-only playback setup, scoped
   metadata/attempt validation, webhook verification/replay handling, recovery,
   failure taxonomy and redacted telemetry. An encode-complete webhook must only
   update processing state. Entitlement/review gates still run before every new
   token. Keep the existing provider serving old assets during any pilot.

5. **Open-source processing.** Missing durable worker queue/lease, isolated FFmpeg
   runner, pinned build/codec policy, resource limits, source integrity checks,
   rendition/manifest/caption output inventory, idempotent completion and retry
   cleanup. Store outputs privately, separate from original objects. Delivery
   needs an authenticated manifest/segment/key policy at the CDN/origin boundary;
   a signed top-level playlist alone does not protect public segment URLs. Scale
   encoding workers down after durable completion; playback reads finished media
   and must not wait for a cold encoder.

6. **Playback descriptor and browser validation.** Add a typed allowlisted
   descriptor (provider/protocol/expiry/approved manifest and caption references)
   after authorization. Update exact Stream URL/kind assumptions in private
   Studio deliberately; do not broaden to arbitrary URLs. Verify HLS subresource,
   CSP/CORS and native Safari behavior. General R2 MP4 playback remains a separate
   supported route until intentionally integrated. Its system-test caption URL
   is not a production subtitle inventory.

7. **Revocation, embeds and analytics.** Existing Stream playback tokens last two
   hours. New denial stops issuance but does not instantly invalidate issued URLs;
   seamless shorter renewal/emergency revocation are unfinished. The requested
   creator/brand/Odoo embeds need an explicit audience/origin/access contract,
   not permanent public media links. Current Stream allowed origins target
   `tngotv.com`, so another website is not automatically an accepted embed.
   Track playback failures and delivery usage without tokens, private URLs or
   account details in logs. No production external-embed acceptance was found.

8. **Operations, copies and live events.** Existing recovery schedules poll
   already-submitted work; they are not FFmpeg workers or elastic compute
   lifecycle automation. B2 replication/restore, CDN choice, independent playback
   failover and off-host alert delivery remain unproven. Keep Mux/OME live as a
   later lane: event capacity, ingest/recording/reconnect, authorized destinations,
   stop verification, cleanup and rehearsal must all be implemented/tested.

## Smallest sensible implementation sequence

| Build | Scope and acceptance | Owner boundary |
| --- | --- | --- |
| 1 — Provider boundary, no switch | Introduce typed provider identity/status/playback contracts and wrap existing Stream inspect/token calls. Keep all current authorization SQL and Stream-only selection. Contract tests prove denied users never invoke the adapter, wrong asset/policy is rejected, unknown provider fails closed, stale completion cannot replace an attempt and failure exposes no URL/token. Existing behavior and tests must stay green. | Studios adapter; Academy/Accounts authorization; Central integrates shared contracts. |
| 2 — Portable derivative model | Add reviewed schema proposal for source identity, separate provider asset/playback IDs, attempt/recovery and immutable approved attachment. No destructive backfill. A fixture can hold two derivatives of one verified source without overwriting its rights/review records. | Central schema; Studios intake; Academy review bindings. |
| 3 — One recorded-video pilot | Choose one optional adapter: Mux R2 ingest, or queued FFmpeg-to-private-storage. Keep feature disabled and current provider default. Test one owned lesson-style sample and one owned high-motion sample privately; no purchase/provisioning is implied by preparing code. | Studios build; Central release; Accounts approves protected-playback integration. |
| 4 — End-to-end acceptance | Verify upload retries/ambiguous allocation, failed encode, missed/replayed/out-of-order webhook, wrong tenant/course/lesson/provider identity, withdrawal, expired/revoked access, Range/seek, mobile HLS, captions and safe error recovery. Measure US startup/rebuffering first, then Europe/Asia. Existing proposed performance targets are targets, not achieved metrics. | Shared acceptance with recorded evidence. |
| 5 — Operations and embeds, then live | Establish original/derivative retention, independent restore test, metering, external health alert and controlled embed authorization. Rehearse live capacity and termination separately before enabling events. | Central infrastructure; Studios operations; Accounts access. |

Build 1 is useful now without choosing Mux versus open source. Build 3 should not
quietly expand into a full provider migration. Keep the old derivative and
playback route available until the new path passes acceptance; record rollback
as a routing/configuration change, not deletion of originals or review history.

## Verification baseline to reuse

Relevant existing tests include `tests/academy-media.integration.test.mjs`,
`tests/media-recovery.integration.test.mjs`,
`tests/r2-multipart-completion.test.mjs`,
`tests/version-43-stream-direct-upload.test.mjs`, and
`tests/version-44-private-studio-playback.test.mjs`. They include migrated-SQL,
state/race and mocked-provider cases; mocks do not prove hosted media delivery.
No tests were rerun for this read-only inventory. Application changes must run
the repository's `node scripts/cloud-verify.mjs`, then separately authorized
hosted/provider acceptance. Preserve existing Site, DB/BUCKET bindings, Stripe
test mode and every original/editorial/entitlement boundary.
