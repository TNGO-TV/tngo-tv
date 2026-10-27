# Thread 2 validation, 27 October 2026

Status: **Blocked for release. All eight package branches are reviewable drafts.** No deployment, workflow, production, secret or Odoo change was made.

## Candidate and checks

Local combined source candidate: `c12ce8207ee8c922da3ce8909dd143c89a082a65`, assembled from T2-A through T2-G. The H journey test was run against this candidate before committing this report. This is a local candidate, not the integration branch or a release SHA.

- Node 22.23.4.
- Production build: passed.
- Full repository lint: passed with 0 errors and 147 warnings.
- TypeScript: passed on the combined source; final check repeated after the Business caption connection.
- Selected Studio regressions: 21 files passed, 0 failed, approximately 42 seconds.
- The additional Creator-page compatibility checks in `academy-elearning-record.test.mjs` pass (6 checks) after updating their stripped-import harness and old layout assertions for the new shared template.
- A broader repository test run was stopped after it reported those now-corrected Creator checks and booking subprocess failures. The booking checks fail with `spawnSync python3 EPERM` in this environment. The full suite is not a pass.
- These results do not claim that full repository Verify, hosted CI, browser acceptance or real providers passed.

| Required check | Local evidence |
| --- | --- |
| Wrong shape rejected | `studio-mux.test.mjs`, `studio-mux-uploads.test.mjs`, `publish-measured-stream.test.mjs`: provider measurements overrule browser claims; Film/Story/Flare rules reject wrong shape and Story duration. |
| Rights required | `studio-night-run.integration.test.mjs`: a ready Mux original cannot publish without rights and release consent. |
| Unpublished never public | Same journey: private and changes-requested uploads absent from the public endpoint; withdrawal removes the published film. Caption tests deny private and withdrawn media. |
| Brand A cannot touch Brand B | Same journey rejects another channel's publish; upload, caption, management and review tests cover scoped identities and stale versions. |
| Review approve/reject | Same journey exercises changes requested with a note, then approval and separate publish. Dedicated review tests cover role/origin and upload revision invalidation. |
| Edge invalidation on publish | Same journey uses actual migrated SQLite authority queries with the existing #35 edge cache. Publish and withdrawal each create a new reachable cache key and render new HTML. No new purge credential or remote purge service was introduced. |
| Captions | `studio-captions.test.mjs`: VTT limits, current asset, stale writes, private/public access, generation identity and signed provider adapter. Creator public captions remain pinned to the reviewed revision. |
| Creator/Business | Creator receipt/custody/Mux playback and Business profile/media regression files pass; onboarding encryption is exercised with local keys and zero Odoo requests. |

## PRs and merge order

A [#63](https://github.com/TNGO-TV/tngo-tv/pull/63), B [#65](https://github.com/TNGO-TV/tngo-tv/pull/65), C [#90](https://github.com/TNGO-TV/tngo-tv/pull/90), D [#93](https://github.com/TNGO-TV/tngo-tv/pull/93), E [#95](https://github.com/TNGO-TV/tngo-tv/pull/95), F [#96](https://github.com/TNGO-TV/tngo-tv/pull/96), G [#97](https://github.com/TNGO-TV/tngo-tv/pull/97), then H. H deliberately depends on A–G; it does not duplicate their implementations.

Local merge resolutions that the reviewer must preserve:

- Flare composer: keep A's captured form element reset and B's published/pending status.
- Studio content: keep trust, review status, management, captions and the Creator-enabled Flare composer. Keep both upload and Creator queues in owner media review.
- `BrandFollow.kind`: union `brands | creators | businesses`.
- Shared channel page: keep C's explicit Play selection and E/F's visible empty sections.

Migrations: 0110 media review/outbox, 0111 Flare review, 0112 management, 0113 onboarding, 0114 Mux upload receipts, 0115 captions. No migrations outside 0110–0119.

## Blocked — exact actions

- Owner/Dot: verify the test Worker has `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY` and `TNGO_MEDIA_SOURCE_SIGNING_SECRET`, using the approved secret process. Run one real Film, Story and auto-caption request, then private and published playback. Values were not printed, provisioned or changed.
- Owner/Dot: verify the existing `TNGO_SOCIAL_TOKEN_KEK_V1` runtime binding for encrypted onboarding details. Local encryption passed; production configuration was not asserted.
- Owner/reviewer: enable a browser-capable validation environment and capture the touched screens at 390/1440, with TV at 1920. The available Chromium launch fails with an environment permission error. No screenshots or visual pass are fabricated. Figma frames: Studios 192:159/192:565, Creator 191:159/191:302/191:433/191:752, shared Creator 55:160, Business 55:233, supply map 81:2287 in file `OuJqkqHVlyF6IQvoGm5vuC`.
- Owner/reviewer: rerun the full test suite in an environment permitting its existing Python child processes; the blocked files are `booking-online-action.test.mjs` and `booking-online-reservation.test.mjs`. No booking or Odoo implementation was changed.
- Owner/reviewer: obtain green exact-head Verify and required Lighthouse results. Earlier hosted jobs on C/D/E reported startup failures; this report does not diagnose account settings without evidence. Inspect the failed run's startup annotation and correct the named GitHub account/runner setting, then rerun through the approved CI controls. No workflow was edited or run by this thread.
- Owner/reviewer: perform real invitation routing, signed-in channel access and publication journeys after the packages are integrated. Local injected-provider checks cannot certify the live account setup.

## Needs from thread 1

Connect `deliverStudioMediaMail` to the approved SES sender/templates and verify published/needs-changes delivery. Allow the existing signed `/api/internal/original-source/*` provider route through the beta gate; normal Studio APIs remain authenticated. Preserve server-derived Creator role routing.

## Needs from thread 5

Preserve `captionsEndpoint` in shared Watch/Story players and connect existing `film_play_started` analytics to shared channel playback. Business social profiles need their real channel link. No new analytics count is fabricated when PostHog credentials or events are absent.

## Decisions made

Retained originals precede Mux ingestion; only signed playback policies are accepted. Ambiguous provider requests retain a durable receipt and are not repeated automatically. Provider measurements gate readiness. Studio polls readiness while open. Empty content uses existing branded shapes. Public data uses existing release, rights, profile and retained-original authority. Captions use the existing player control; Creator captions go through immutable submission review. The existing revision-keyed cache satisfies immediate edge invalidation without another service.

Short neutral UI labels, status messages and fallback email text introduced by these packages are **OWNER TO CONFIRM**; each package PR records its wording. No public media, rights, analytics or payouts were invented.
