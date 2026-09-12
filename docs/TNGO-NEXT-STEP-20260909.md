# PAUSED — owner moving to a new task, 12 September 2026

Read **docs/TNGO-THREAD-HANDOFF-20260912.md** first. The owner rejected the remaining catalogue-only experience: Shooting Sports and Creators need dedicated public homepages, meaningful creator information and restored homepage substance. This work has NOT been implemented. Only read-only inspection followed the request; then owner paused and authorized this handoff only. Version69 remains live. Do not resume implementation until the owner says proceed. Save a handoff at every subsequent checkpoint; the owner will move to a new task each time.

# Latest channel viewing release — 12 September 2026

Owner said continue the premium broadcast direction. Version69 now live: compact shared channel heroes, consistent film cards and filters, visual Watch channel directory, channel-aware Watch heading, explicit Next film and final Back to films. Fixed next-selection play intent being cleared by old-stream teardown. Removed duplicate Firearms101 breadcrumb. Full cloud-verify passes; local fixtures verify next/pending-skip/retry/focus/phone controls; real public POF three-film next journey and phone next passed. Details: docs/channel-viewing-20260912.md. Human publication and test-only billing preserved. No private media milestone repeated. Physical-device acceptance still outstanding.

# Latest owner design direction and release — 12 September 2026

Owner rejected the earlier Academy font/menu, requested simple premium BKFC-style sports broadcasting for the homepage and consistent quality across brands/channels/components. Completed broadcast design release Version68; details and live evidence in docs/broadcast-design-20260912.md and docs/evidence/20260912/broadcast-design/. Homepage now leads with actual Carbon Hunter film, working Watch action and direct official channel rail. Shared typography verified on all four real brand pages. Academy menu simplified, Firearms101 links to its course, library stays with account, upload templates preserved. Invented scorecard/programme concepts and speculative percentage economics removed from homepage. Full cloud-verify passes, real homepage playback and mobile navigation pass. Physical-device acceptance and owner assessment of this design remain outstanding. Billing test-only, human publication controls intact, classifier unconnected. Do not restart prior upload fixes or banner milestone.

# Latest completed Academy layout milestone — 12 September 2026

Owner requested an Udemy-style Academy layout, visible video/banner placeholders backed by real upload destinations, reusable media/ad templates, and exact navigation: Academy → Firearms 101 → Range Days → Precision Rifle → Reloading → Tactical Training. Completed and deployed. Do not restart the earlier upload repair; that remains completed.

Final live release Version 67, environment 14, deployment appgdep_6aa59b0e50e88191836c8be89817d467 succeeded 2026-09-12T18:34:19.249324Z. Native source d2d45b45f57fd26ba5c7b0a1c28c5de6e9597b4a. Main implementation 1bb684d; final navigation/evidence fa761c6. Version 66 installed the additive 0031 Academy banner/category migration and banner backend; Version 67 completed legacy-route consistency. Existing Site/DB/BUCKET/public audience preserved. No replacement site or new infrastructure.

Customer-visible: search-led Academy catalogue, compact course cards, visible feature/ad spaces, one-screen course-plan trailer/lesson placeholders, next lesson and Course Outline/Essentials/Recommended Tools tabs. Exact six-link Academy subject navigation is live; old /academy/firearms-101 now delegates to the same layout. No fake courses for Range Days, fake prices/ratings, instructor attribution or published videos. Four owner-announced courses remain upcoming; Castle is grouped under Tactical Training. Their Studio starter selects a private draft title/category; published matching slugs replace announcement cards and upcoming links redirect to the real course.

Backend destinations: existing course cover/trailer/lesson upload workflow retained. New owner-only /studio/academy-layout exposes seven named image slots: Academy feature + five subject feature banners (1600×500 recommended) + Academy advertising (1600×400 recommended). Covers and videos use 16:9 templates (1920×1080 recommended). Owner uploads PNG/JPEG/WebP through existing protected R2 artwork workflow, saves draft, explicitly confirms publication, or pauses to restore placeholder. Image fitting avoids cropping. Server checks owned ready assets, rights/publication confirmation, safe links, version conflicts, owner access and request limits. Public routes return only active artwork, never private storage keys/draft image bodies. Templates do not authorize public ad publication automatically.

Real provider acceptance: generated 1600×400 / 29,191-byte PNG uploaded to Cloudflare R2 (201), saved to academy_sponsor as draft (200), reloaded in the owner form with its headline. Asset asset_partner_c5e7008be34ab0da33952b074b0852c1. Public image query returned banner:null; anonymous save 401. This single clearly named PRIVATE template-test banner remains draft; replace it with actual approved artwork through the owner screen. No test ad published. Owner session revoked and temporary credential file removed. Live course-session response confirmed all six Academy destinations, including the four new empty subjects. These are navigation/course destinations, not fabricated published courses.

Validation: Site identity/typecheck/lint/production build passed; final complete tests 237/237. Old copy/route assertions were updated to test the requested layout and shared route. Local browser 1440×1000 and simulated 390×844 exercised topic search, no-results/reset, subject selection, Firearms 101 placeholder lesson selection/next and resource tabs; phone overflow fixed. Final LIVE browser checked exact six tab labels, old Firearms 101 path using the shared filtered catalogue, and root Academy tab. Physical devices remain unobserved. Evidence docs/evidence/20260912/academy-templates/{layout-check,live-banner-upload,live-navigation}.json. Standards/owner workflow in docs/academy-template-standards-20260912.md.

Assessment links: https://tngotv.com/academy ; course template https://tngotv.com/academy/upcoming/firearms-101 ; owner banner upload https://tngotv.com/studio/academy-layout . Course uploads remain /course-studio → course → Uploads. Temporary Vite preview stopped after release; production hosting continues.

Remaining: owner design/content assessment; actual instructor/course content and trailers; actual human review/approved attachment from the earlier private-video milestone; content-classification provider; legal/commercial launch decisions; physical-device and international delivery acceptance. Stripe remains test-only. Existing original videos remain in Cloudflare; only the new private banner test was added in R2. No original films were copied to VPS. Stop at completed requested layout/template milestone.

---
# Latest completed upload repair — 11 September 2026

The owner explicitly directed fixing the issue rather than ending at a failed checkpoint. Completed the repair and proved actual upload, encoding and private Course Studio playback. THIS SUPERSEDES prior “missing upload address” blocker statements. No new management connection or owner dashboard steps were needed.

Root cause and fix: live reproduction on Version 64 recorded STREAM_DIRECT_INVALID_LOCATION. The real successful response after the fix used upload.cloudflarestream.com; the old URL validator only trusted api.cloudflare.com and videodelivery.net hosts. Added that exact Cloudflare upload hostname, retained HTTPS/no-userinfo checks and now reject non-default ports. Also verify exact provider metadata/creator and apply/verify signed playback plus allowedOrigins=['tngotv.com'] before exposing a direct upload address. A provider-created reservation alone is not proof of proper upload or privacy configuration. No wildcard allowance for unrelated hosts was added.

Validated with node scripts/cloud-verify.mjs: correct Site identity, typecheck, lint, production build and 235/235 tests. New fixtures exercise the actual-host-shaped URL, privacy correction, and hostile/lookalike/HTTP/userinfo/non-default-port rejection. Fixtures are separate from the following live provider evidence.

Released Version 65, environment 14, deployment appgdep_6aa442a0ef888191bfb6bd32e569ae08 succeeded 2026-09-11T18:04:35.928765Z. Native source bc0b6d806ef626e2e1ba892c76c3ca19192eabe0, development fix 960ec18. Sites URL https://tngo-tv.zenas-capetown.chatgpt.site; custom domain https://tngotv.com. Existing public catalogue, billing and audience unchanged.

Real acceptance: approved production owner authenticated; one new generated silent 3-second technical clip in test-browser memory, not an imported film moved to VPS. Reservation POST 201; returned host upload.cloudflarestream.com; direct TUS PATCH 204 with Upload-Offset=28099 matching all 28,099 bytes. Reservation academy_upload_4b4885e7-6110-46a5-8c66-4f4a35b9ac3c progressed uploading/version 2 to quarantined/version 3. Provider 77e72563a72ee037804481b811b1ad70. Technical screening POST 200: identity match, signed private delivery, ENCODE_READY; manual_required, revision 3, attempt 1. Automated content classifier remains explicitly not_connected.

Actual UI acceptance: navigated Course Studio → Lessons & modules → selected the existing Private technical media acceptance September 9 draft → Uploads → Watch private preview. The site's real CourseVideo player decoded and played: readyState 4, 426×240 output, duration 3 seconds, currentTime >0.5s, 9 decoded frames. Anonymous preview POST returned 401. Attempt to attach without approval returned 409 ACADEMY_MEDIA_NOT_APPROVED. Actual UI approval button remained disabled without human confirmation and notes. No approve/reject action performed; no publication or attachment fabricated. Evidence docs/evidence/20260911/upload-repair/{reproduced-failure,actual-transfer,actual-private-playback}.json. Session revoked afterward; temporary auth material removed.

Completed milestone: broken direct-upload validation repaired and deployed; real technical upload → provider processing → quarantined human-review queue → authorized preview proven. Remaining intentional human step: owner reviews the complete technical clip, findings and rights in that draft, records notes and approval if desired, then attaches. Keep this technical draft unpublished. Actual attachment AFTER human approval remains unobserved; denied attachment is proven. No owner signup walkthrough required to complete the bug repair.

Other remaining dependencies are separate: owner-identified Academy trailers, unreferenced private catalogue coverage, automated content classification provider, physical-device observation, legal/commercial launch decisions. Stripe remains test-only. Original 41 archived objects remain in Cloudflare R2; no original videos copied to VPS. Earlier empty provider reservations were not deleted or reused with reconstructed URLs; they remain as audit evidence and follow existing expiry handling. Do not create more diagnostic upload keys now: working acceptance is complete.

Lesson: a repeatable validation failure in our own adapter is an implementation bug to resolve, not a provider-access checkpoint. Capture a safe failure code, repair the narrowly identified validation path, and continue to real bytes/encoding/player evidence before reporting completion. Exact host support is now confirmed by live provider output, not inferred from fixtures or guessed from a video ID.

---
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
# Latest Central-resumed checkpoint — 11 September 2026

Owner resumed this existing task. Version 62 remains deployed; no product code/deployment changed. See docs/private-media-checkpoint-20260911.md for the completed first checkpoint and exact provider dependency.

Clerk management access IS WORKING again. Verified approved owner session reached private catalogue and deployed Check upload connection. Exact saved reservation now failed/version 2 after expiry; inspection found matching PRIVATE Stream video a3f8012611df38f4a683272ea1073ba4. No duplicate upload/key, no bytes transferred or approval claimed. Provider admin must reconcile the original expired upload address/record before further transfer; no direct Cloudflare management connection is available here. Do not ask owner to rerun the already completed inspection or initiate another Clerk login based on stale notes below.

Private catalogues returned 200: 40 brand uploads / 5,007,016,635 bytes, only one Academy technical draft and no lessons. Three historically missing hashes now map exactly to the three POF originals (detailed receipt). R2 presence/size and object-key reads still unverified; historical verified labels are not new HEAD checks. No named Academy trailers located, no assertion unlisted files absent. Evidence saved under docs/evidence/20260911/private-reconciliation. Physical-device and content-classification acceptance still outstanding. Stop at provider recovery dependency; future actual review must be performed by owner.

---
# Latest media-access checkpoint — 11 September 2026

Owner supplied TNGO-TV-MEDIA-ACCESS-20260911.txt directing inspection of existing cloud media before requesting external folders. Read and executed read-only work; Version 62 remains deployed, no new access mechanism or deployment.

Current public inventory: 40 films — Hardy 21, Archon 10, Grayboe 6, POF 3. Real checks: 39 public playback endpoints and HLS manifests returned 200; one existing static MP4 HEAD returned 200. 39 Stream IDs recorded without saving signed URLs/tokens. These are current provider playback checks, not new uploads or R2 original checks.

Live D1 transfer catalogue: all 37 rows paginated using next_offset; 37 exact film-ID matches, 4,969,533,398 bytes, 37 recorded SHA-256 values. Transfer rows retain historical rights_hold; public approvals remain separate. Three POF originals do not appear in this transfer table. Do not infer their file metadata or associate them with the three missing hashes by count alone.

Full report docs/media-inventory-20260911.md; exact inventories docs/evidence/20260911/media-inventory/{combined,transfers,playback}.json. No exact Academy trailer match found among inspected titles/filenames. Unlisted private catalogue coverage remains incomplete, so no claim that the Academy source files are genuinely absent and no repeat external-folder request yet.

Unresolved: fresh R2 HEAD presence/size and actual object-key mapping. Owner media review and old source route both return 401 AUTHENTICATION_REQUIRED in this session. The old source route is retired (410 after auth), not a way to retrieve originals. Sites schema overview omits media_assets/media_uploads from returned identifiers despite reporting no omission; do not guess table reads. Need authorized owner session or Sites Settings full asset mapping, then safe server-side HEAD checks. Clerk management session expiry remains distinct from website auth and Stream playback (which worked). No original body downloaded, no missing-object conclusion, no rehash of 5 GB. Saved technical reservation stays separate/unmodified.

---
# Latest continuation — 11 September 2026, upload inspection

Owner said Please continue after Version 61. Completed and deployed Version 62, environment 14, appgdep_6aa33c9e1fd881918cb6691a27f58e12. Version appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_6d7350aafb888191a1a2be1fce3e20c9. Sites source 1d5b427d93e33e84ffdd4cb6a740d88945778fb3, development code 4ca690e. Public https://tngotv.com.

Owner-only Check upload connection now inspects the exact unresolved reservation through existing hosted Stream configuration without mutations or duplicate provisioning. 229 tests/typecheck/lint/build passed; fixtures are not live provider verification. Deployed anonymous inspection returned 401. Full receipt docs/reservation-inspection-20260911.md.

Actual Stream reservation still provisioning with null provider ID and expired window. No bytes uploaded. Clerk management session is now expired (website auth untouched); fresh automated owner-session/provider inspection is blocked until CLI reauthentication or the signed-in owner runs the Studio action. Trailer folder question remains unanswered. These are the exact remaining inputs, not a request to recreate any application or change production access. No new reservation keys, invented course videos or publication approvals.

Next: owner opens Course Studio, selects the saved Private technical media acceptance September 9 draft, opens its media panel and runs Check upload connection; capture result and reconcile the original reservation. Obtain actual trailer folder. Keep Google test-user restriction, human publication and test-only billing. Classifier still unconnected.

Earlier dated checkpoints below retain historical release status; this section supersedes them.

---
# Latest checkpoint — 11 September 2026

Owner explicitly resumed TNGO only through TNGO-TV-RESUME.txt. Completed the authorized bounded product/mobile milestone and STOPPED as requested; do not begin a follow-on task without owner direction.

Public Version 61 is now successfully deployed, environment 14. Deployment appgdep_6aa3359a00048191932276f0261018a5; version appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_1d646be729d48191ac5a54ce7380f31b; Sites source 7a7ff401fdbeb44f703f2c420037d18f21e8a7a8; development code cd9b035. Public https://tngotv.com.

Repaired Firearms topic search, phone Escape focus, course-plan anchors/breadcrumb readability and visitor player labels. 227 tests plus typecheck/lint/build passed. Browser local/media and real public journeys passed; see docs/product-resume-20260911.md and docs/evidence/20260911. First deployment reported generic failure while serving the new working code; one same-version retry succeeded. No unchanged prior release was redeployed.

Four course plans and three Firearms topics remain honest announcements without playable lessons. Existing owner authentication, Google test-only restriction, human review/publication, test-only Stripe, and the exact private Stream hold below remain unchanged. No new provider upload/classification verification. Owner media and substantive design direction remain outstanding. Next focused task, only when requested: resolve saved Stream provisioning hold and attach supplied trailers via the private review workflow. Physical-device acceptance remains outstanding.

---
Historical September 9 checkpoint follows; current release statements below are superseded by the September 11 receipt above.

# TNGO next-step checkpoint — 9 September 2026

## Current state

Continue the existing TNGO task and application. Receipts: START-ENGINES-20260909/05-tngo-tv.md and TNGO-PRODUCT-MOBILE-20260909. These were steering, not restarts. Do not rebuild completed pricing/moderation/private-media foundations or recreate Clerk.

- Public **Version 60** deployed successfully, environment **14**.
- Deployment: `appgdep_6aa1a6439ef08191bb15c3d49a6c8b35`.
- Version: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_f43535aa08e48191833c658ed06273a1`.
- Native source: `8cc28c46d778c007ce534695c156ac4c60acf29e`; development code commit `e389bba`; see course-plan restoration receipt. Later documentation-only checkpoint commits may follow.
- Validated archive: `/tmp/tngo-course-plans-release.tar.gz`; provider content hash `sha256:089665c7a540fc8c53c95a17f1af5d865cf2bacefeadcc1b886c261aca0978b6`.
- All 227 tests plus typecheck, lint (warnings) and build passed. Log `/tmp/tngo-product-studio-verify.log`.

## Clerk is activated, not pending setup

Same approved application `app_3J5FDk6kQfWbfofchl1ZticbuWz`, production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4`, domain `tngotv.com`. DNS, SSL, email domain and Google configuration verified. Owner explicitly keeps Google restricted to test users.

Owner completed registration: `user_3J6HradogCkN3olu3AaC47R4fTt`, verified primary email zenas.capetown@gmail.com, not banned/locked. Existing active organization owner membership was read and confirmed. Exact subject binding and activation are now hosted, preserving unrelated settings. Production browser session showed Platform owner, Studio inventory and Academy Studio access 200; sign-out returned account API 401. No reset or blanket role promotion occurred.

## Restored course announcements

Owner corrected the missing public course plans. Version 60 restores all four supplied titles and the three Firearms 101 topics with searchable cards and linked plan pages. These are visible In preparation announcements, not published playable learning. See docs/academy-course-plan-restoration-20260909.md.

## Product milestone

Read `docs/product-mobile-20260909.md` and its final evidence addendum. Watch now has a durable channel-discovery route. Mobile primary navigation, media controls, fullscreen fallback, retry, channel partial/empty/error handling and searches/filters were repaired. Final narrow homepage correction fixes min-content/grid overflow. Source-based old tests were updated for intended routes and accessible markup; opt-in browser regressions are under scripts/acceptance.

Browser evidence and screenshots: `/tmp/tngo-product-evidence`. Chromium desktop emulation is not physical iPhone/Android acceptance. Preserve this distinction and Google test-user restrictions.

## Precise private-media hold

Authenticated production created private draft `programme_academy_d7d07aa2-be8c-4cfc-9cf6-7db9a116612a`, labelled Private technical media acceptance September 9. It is not a real instructional course and must never be published.

Reservation `academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb`, asset `asset_ad47aaef-2dab-4ab4-a58e-6b987f30e512`, request key `technical-video-20260909-owner`: real database reservation succeeded, provider provisioning failed before a validated upload URL/UID returned. Status is provisioning; provider ID is null. No bytes were sent, no processing/review/attachment/playback claimed. Do not retry with a new idempotency key. A generated 19,159-byte silent WebM technical clip was prepared in the browser only.

Existing Stream token is write-only in hosted settings, and no direct Cloudflare management session is available. Owner/provider operations must inspect the Stream account for a reservation named for the exact asset and confirm the direct-upload request/entitlement before recovery. The response did not preserve enough detail to distinguish transport, provider rejection or malformed response; do not invent a specific permission error. Version 58 now gives an actionable 503 instead of generic 500 for future ambiguous failures and preserves reservation idempotency; new regression test proves no duplicate provider call.

Technical processing is not automated content classification. No classifier is connected. Human media review and course publication remain separate mandatory controls. Stripe remains test-only; no live charges or payouts.

## Legal and continuation

Legal CURRENT-HANDOFF.md and IMPLEMENTATION-HANDOFF.md were read. Product corrections were delivered as a separate file to its workspace; drafts remain drafts. Keep USA-facing direction, unknown incorporation/state coverage and unsettled commercial terms explicit.

Continue from actual public behavior. Do not end at a login-only plan, repeat setup approval, publish private fixtures, or borrow AmmoSync/LOKD resources. Complete remaining real-device, course-content and provider-dependent acceptance honestly without inventing catalogue records.
