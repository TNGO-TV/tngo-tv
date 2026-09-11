# Latest continuation — fresh private upload, 11 September 2026

Owner said “Please continue” after the fresh-upload next step, authorizing the fresh technical attempt. One new reservation was created; no further duplicate attempt. Owner-approved production account authentication was used and temporary sessions revoked. Existing video files remained in Cloudflare; only a newly generated silent technical canvas clip existed in test-browser memory.

Actual attempt: POST returned 503 ACADEMY_STREAM_RESERVATION_UNCONFIRMED. New reservation academy_upload_c2573b3d-3214-4c45-9d56-3e0fa569b3a3, asset_2a6e6400-eaed-404d-9c4f-10193e5c3713, filename private-technical-acceptance-20260911.webm, 28,099 bytes, provisioning/version 1, expiry 2026-09-11T23:36:13.567Z. Exact provider inspection returned 200 and found private provider 607ac42f8607d0c862519e2bf889395f in pendingupload, readyToStream false. Zero video bytes transferred. Original September 9 reservation preserved unchanged. No processing success, human review, attachment, playback or classification claimed. Evidence: docs/evidence/20260911/fresh-private-upload/attempt.json.

Independent fix completed: previously the provider exception was entirely swallowed. Failed connection requests now persist an allowlisted STREAM_DIRECT error code, asset ID and media version in append-only audit_events; owner inspection reads it and Course Studio shows it. Raw provider bodies, credentials and upload URLs are excluded. Unknown exception text maps to generic safe code. Idempotent replays still cannot create another provider job. No migration/new infrastructure required. Old failures cannot gain retroactive diagnostics; absence must not be presented as a successful connection.

Validation: node scripts/cloud-verify.mjs passed Site identity, typecheck, lint, production build and all 233 tests. Tests prove redaction, exact reservation audit and no duplicate provider creation; these are local fixtures, not live successful uploads. Development code 4664b1f; deployed Version 64 / env 14 / native source bf04eb8fdeb305b646abc0318d3f8cf1c1b7d5b9 / deployment appgdep_6aa43d2d27a881919187545d1b50856f succeeded 17:41:25 UTC. Release URL https://tngo-tv.zenas-capetown.chatgpt.site; public custom domain unchanged.

Precise blocker: live Stream reservation creation works, but the app failed before saving the one-time upload location. The previous implementation retained neither its precise exception nor response headers. No supported saved-address recovery path is available for the unbound provider record. The exact failure branch (missing/invalid media header, rejected Location, response/network handling) remains unproven; do not call a guessed hostname defect the root cause. New diagnostics address future evidence, not this lost address. A controlled provider troubleshooting/replacement path is still needed to complete private upload; do not casually create another idempotency key or claim a dashboard login by itself recovers the address. Existing hosted Stream credentials work; no new Clerk/Google/Cloudflare login has been requested. Direct management tooling is absent and hosted secret values are redacted by Sites.

Preserve human publication/review, Stripe test-only, physical-device acceptance outstanding, content classifier unconnected, exact Academy trailer identification pending. The full private journey remains unfinished. Latest state supersedes older notes saying a fresh attempt is still waiting for authorization.

---
# Latest backend recovery checkpoint — 11 September 2026

Owner authorized using the existing hosted backend connections instead of depending on a dashboard login. Completed and deployed Version 63, environment 14, deployment appgdep_6aa42c0361f88191ab7d536936baeb9c (succeeded 16:28:11 UTC). Native source 65dc6d5340afce8cc034953b661c9e5cfd78517c; development implementation 3e73143. This supersedes older statements that fresh original checks require direct Cloudflare management access.

Built: owner-only, bounded, paginated original-object HEAD inspection using existing R2 BUCKET; provider processing/expiry details on Check upload connection; conditional recovery of the exact ready/private/restricted provider video into quarantine with optimistic version guards. Recovery does not reserve a new upload, approve content, attach or publish. Server-side access/rate controls apply. No infrastructure or credentials changed.

Real provider evidence: owner authenticated through existing approved production Clerk account. All 41 catalogued R2 originals exist and match recorded byte sizes (5,007,083,732 bytes, including the separate 67,097-byte system test). All 40 brand originals match (5,007,016,635 bytes). 38 of 41 have recorded checksums; three POF originals lack historical hashes. Hashes were NOT recomputed. Only HEAD metadata was retrieved; videos remain in Cloudflare, not transferred to VPS. This is complete coverage of catalogued owned-original keys, not an unreferenced bucket listing. No named Academy trailer located in this catalogue.

Exact saved reservation academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb remains failed/version 2. Matching provider a3f8012611df38f4a683272ea1073ba4 returned pendingupload, readyToStream false, uploadExpiry 2026-09-09T23:57:46.412Z, recoverable false at 16:29 UTC. Actual recovery POST refused 409 ACADEMY_RECOVERY_IDENTITY: the provider record did not satisfy the required TNGO allowed-origin restriction (the earlier inspection established exact metadata/private identity). It therefore did not reach the later unfinished-upload rejection guard. A subsequent authenticated GET proved reservation unchanged. Anonymous same-origin catalogue and course-media requests both returned 401; missing-Origin request returned 403. No new key/reservation or bytes created.

Validation: cloud-verify Site identity/typecheck/lint/production build passed. Its first test run exposed two new fixture errors; fixed fixtures without changing the built source, then complete suite rerun with host execution passed 233/233. A sandbox run reported only file-level totals and is not the acceptance evidence. Local fixtures prove ready/private recovery to quarantine and unfinished rejection; these are NOT live processing or classification proof. Production proves actual R2 presence, Stream pending state and denied recovery/access. Evidence: docs/evidence/20260911/backend-recovery/{provider-checks,denied-recovery}.json.

Remaining milestone: no completed private upload/process/review/attachment/playback journey yet. The original provider address expired with no playable upload and cannot be reconstructed from its ID through the existing supported path. Owner authorization for a fresh technical upload reservation is required to supersede the prior explicit no-new-key instruction; do not ask owner to repeat the dashboard/Clerk inspection. Any new reservation must retain signed playback and required TNGO origin restrictions, and technical fixture status. Actual human review remains the owner's action. Course trailers must be owner-identified before attachment; unreferenced storage coverage is still incomplete, so do not assert trailers absent everywhere. Automated content classification remains unconnected. Physical-device acceptance remains unobserved. Stripe remains test-only; publication controls unchanged.

Lesson: distinguish dashboard session access from the already-authorized hosted provider connection; use narrow owner-only server routes and metadata checks first. Stop at this accepted backend inspection/recovery checkpoint; no new infrastructure, keys or fabricated approval.

---
# Central resumed milestone — private-media checkpoint, 11 September 2026

Receipt: owner explicitly released TNGO to resume its existing task. Started at clean 281e343 with Version 62. Read all three requested checkpoint documents. No duplicate task or other project work; no public-film audit repeated.

## Current provider evidence

Clerk management authentication is now valid again: doctor reached the existing TNGO application and production instance. The prior expired-session blocker is superseded. No login flow, account recreation, credential rotation or hosting settings change was performed. Existing production keys were retrieved into a protected temporary file solely for the approved owner session; file removed and both short-lived test sessions revoked.

Verified the explicitly approved owner’s current primary email verification and account status before session creation. The first script encountered an empty/non-JSON response before persisting evidence; allowed the session to settle and captured response statuses in the completed run. GET /api/academy-studio/courses is unsupported (405); the correct existing GET /api/academy-studio/session subsequently returned 200.

Deployed POST action inspect returned 200 at 2026-09-11T14:10:59.278Z for:
- course programme_academy_d7d07aa2-be8c-4cfc-9cf6-7db9a116612a
- reservation academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb
- asset asset_ad47aaef-2dab-4ab4-a58e-6b987f30e512
- media version 2
- result found, matching private Stream video a3f8012611df38f4a683272ea1073ba4.

The reservation GET shows failed/version 2, expired 2026-09-09T23:57:46.412Z, no upload URL or screening. This replaces the earlier provisioning/version 1 observation. Existing scheduled expiry recovery can make this transition; this inspection did not do so. A found private provider record proves provisioning occurred, not that bytes were uploaded, encoded, screened or reviewed. No duplicate key/reservation, upload, binding change, approval or attachment was made.

## Private catalogue evidence

Authenticated GET /api/studio/media-review, /api/studio/drive-migration, /api/studio/media-uploads and /api/academy-studio/session all returned 200. Brand upload catalogue contains 40 archived video records totaling 5,007,016,635 bytes. Academy contains only the existing technical draft, zero modules and lessons. No owner-named Academy trailers were located in these accessible catalogues. This does not prove that unreferenced bucket objects are absent.

The three historically missing recorded checksum asset IDs can now be mapped exactly, not inferred by count:
- asset_80ffd4c3-8a0e-4397-8aa2-f7b29a51627e → pof-usa-revolution-di.mp4, 12,281,130 bytes.
- asset_edd770b5-720b-4e58-8c79-3f452fd1a199 → pof-usa-renegade.mp4, 14,447,744 bytes.
- asset_d0097b75-d0a7-4438-b0a6-76ab8106829a → pof-usa-revolution.mp4, 10,754,363 bytes.
Their upload rows contain historical verified status and dates. Those values are not fresh R2 HEAD checks or recomputed hashes. Existing routes do not expose original object keys or a read-only HEAD inventory. No mutating archive verification action was used just to list storage.

## Exact remaining dependencies / stop receipt

No direct authenticated Cloudflare management capability is exposed here. A Stream administrator must inspect video a3f8012611df38f4a683272ea1073ba4 and the original expired direct-upload request: determine whether its original upload address can be recovered/resumed or whether it is an expired empty provider reservation. Do not reconstruct an upload URL or generate a new reservation/key without that reconciliation. The current deployed inspect action is read-only and does not recover expired upload URLs. The owner does not need to repeat it or sign into Clerk again for this recorded result.

One actual private upload → processing → human review → attachment/playback remains unproven. Human review must remain a real owner action; no checkbox or approval was fabricated. Owner-identified Academy trailer material is still needed, but private original inventory should precede another external-folder request. Original R2 presence/size and full object-key inventory remain outstanding; no missing-object assertion. Physical-device acceptance and automated content classification remain outstanding. Test-only billing/publication controls preserved.

No product source changed, so no redundant tests/build/deployment. Version 62 remains the accepted public release. Stop this checkpoint at the precise provider recovery dependency rather than waiting out 90 minutes. Evidence: docs/evidence/20260911/private-reconciliation/owner-provider-evidence.json.

## Follow-up access check

Owner requested continuation again. Wrangler 4.92.0 whoami confirmed no Cloudflare management authentication; no Cloudflare/Stream management connector is exposed. No fresh login started while owner readiness is unknown. Owner readiness question is pending. Reviewed current Cloudflare direct-creator/TUS documentation (https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/): creation returns its one-time upload address in Location. The previous original response was not preserved, so a URL-validation failure remains only a hypothesis, not an established cause; no speculative allowlist change made. Wrangler login scope options were inspected before proposing access; do not assume a Wrangler login grants Stream API access. No uploads, keys, source changes, tests or deployments repeated.
