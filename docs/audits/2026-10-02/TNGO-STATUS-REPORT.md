# TNGO source and repair report

Prepared for the owner on 2 October 2026. This report inventories the current application, identifies where its source and media live, and separates implemented work from production acceptance and missing functionality.

**Overall assessment: TNGO has a substantial deployed application, but it is not verified launch ready. Public video playback is a confirmed defect. Many other components exist and pass local tests, but their complete hosted customer journeys remain unaccepted. Native mobile and social infrastructure include explicit prototypes, not finished production products.** No defensible overall completion percentage can be calculated from the evidence.

This is a source and evidence audit, with fresh Site metadata and the latest real playback diagnostic. It is not a fresh end-to-end test of all routes or a complete inventory of every cloud object. No application repair, provider change, data publication or deployment was made for this report. The requested playback repair remains open.

## Current source and deployed release

| Item | Verified state |
| --- | --- |
| Active integrated checkout | `/srv/ammosync/workspaces/tngo-tv-current` |
| Branch | `codex/tngo-integrated-recovery` |
| Source at start of audit | `29f369d`, deployment-receipt documentation commit; working tree clean |
| Deployed application source | `c2c9b1a637867ce6be25eeecc0fc095ce8b3ed02` |
| Current Site version | v107, confirmed through Sites metadata during this audit |
| Public address | https://tngo.tv |
| Native hosting address | https://tngo-tv.zenas-capetown.chatgpt.site |
| Site ID | `appgprj_6a8c3d1418188191a3467d4d3b44d2b5` |
| Infrastructure | Cloudflare deployment managed through Sites; D1 binding `DB`; R2 binding `BUCKET` |
| Audience and environment | Public; successful v107 receipt records environment revision 18 |
| Latest full verification | Identity, TypeScript, lint, production build and 84 test files passed before v107 |

The checkout contains **1,556 tracked files, 54 page routes, 125 API routes, 44 SQL migration files and 84 top-level test entrypoints** at the audited commit. Those are inventory counts, not claims that every workflow is complete or tested live. Older records quoting 42 pages and 112 APIs are out of date.

The current Git `origin` is `https://github.com/zenascapetown-code/tngo-tv.git`. The Sites release repository is a separate managed Git endpoint used by the supported hosting workflow. v107 source was pushed there successfully. This audit did not verify the current remote GitHub branch tip; do not assume the GitHub mirror contains every recent Sites release merely because it is configured as origin.

Source of truth: the integrated checkout plus the exact deployed commit and Sites release receipt. A similarly named directory, a generated build or an older owner branch must not be substituted without reconciling history.

## Where the files live

All paths in this table are relative to the active checkout above.

| Location | Contents and role |
| --- | --- |
| `app/` | 306 tracked files: public pages, account/Academy interfaces, Studios, UI components, CSS and API route handlers |
| `app/manufacturers/` | Shared brand pages, selector, official media library/player, enquiry form and portrait viewer |
| `app/watch/` | Watch landing page, permanent film pages and short-form discovery |
| `app/academy/`, `app/course-studio/` | Learning, learner playback/progress and course authoring |
| `app/brand-studio/`, `app/studio/` | Brand and owner operations, publishing/review and administration |
| `app/api/` | The 125 API routes; authorization, read/write and media-control entrypoints |
| `lib/` | 95 tracked files: server services, authentication, domain rules and client helpers |
| `lib/server/cloudflare-stream.ts` | Stream provider integration, signed playback token and HLS URL generation |
| `db/` | Database connection and Drizzle schema |
| `drizzle/` | Migration SQL and metadata; SQL numbering runs from 0000 through 0043 |
| `worker/` | Cloudflare Worker entrypoint, origin handling, page recovery and owner-backup implementation |
| `public/` | 71 tracked static assets, including brand imagery, fonts, existing logos, manifest/service-worker assets and selected local video assets |
| `data/` | Eight tracked manifests/configuration files for media provenance, selected media and brand presentation; not the full video store |
| `contracts/` | Platform API contract and explanatory README; reconcile contracts with implementation before relying on them |
| `scripts/` | 93 tracked verification, acceptance, import/recovery and operational scripts |
| `tests/` | 90 tracked files including fixtures/helpers; 84 top-level test entrypoints |
| `docs/` | 751 tracked documentation/evidence files at audit baseline; plans, handovers, receipts, screenshots and runbooks |
| `evidence/` | Additional release/integration evidence outside `docs/testing/evidence/` |
| `mobile/` | 17 tracked files for the isolated Expo/React Native foundation and fixture preview |
| `prototypes/social/` | Isolated room-transport and relational-feed experiments |
| `ops/` | Recovery service/timer definitions and operational configuration inventory |
| `.openai/hosting.json` | Existing Site identity and logical database/storage bindings |
| `package.json`, `package-lock.json` | Application scripts and pinned dependency graph |
| `.git/` | Local history and Git/worktree metadata |

The complete current tracked-file list is in **`tracked-files.csv`**, including absolute paths. **`routes.csv`** lists page/API source files. **`inventory.json`** records the baseline and counts. These inventories deliberately exclude secret values and cloud object keys.

Generated/local material is separate: `node_modules/` contains installed dependencies; `dist/` contains generated deployment output; `.sites-runtime/` contains acceptance bundles and release archives; `.wrangler/` contains local runtime state. These are not source backups. The v107 archive is `.sites-runtime/brand-journeys-v107.tar`; its hash and deployment identifiers are recorded in the publication receipt.

Local `.env.local` and `.dev.vars` exist and are ignored by Git. Their values were not inspected. Production credentials belong in hosted secret settings. Copying the source alone does not copy database contents, original videos, hosted secrets or provider configuration.

## Other TNGO source locations

These paths were observed on this host. Their different commits do not, by themselves, mean work is missing from the integrated branch; integration must be checked by history/content, not directory names.

| Absolute directory | Observed state and purpose |
| --- | --- |
| `/srv/ammosync/workspaces/tngo-public-experience` | Owner worktree, `e16e570`, public/policy work |
| `/srv/ammosync/workspaces/tngo-studios-operations` | Owner worktree, `fdc97f8`, operational work |
| `/srv/ammosync/workspaces/tngo-central-so4` | Central integration worktree, `3e3b09c` |
| `/srv/ammosync/workspaces/tngo-studio-team-readiness` | Studio agreement worktree, `b0780ed` |
| `/srv/ammosync/workspaces/tngo-odoo-app` | Application integration worktree, `013c1ee`, learning/Odoo release source |
| `/srv/ammosync/workspaces/tngo-odoo-integration` | Separate integration package directory; not a Git checkout in this inspection. Bridge package is under `integrations/odoo/bridge-service` according to its handover |
| `/srv/ammosync/workspaces/ammosync-housekeeping-v51/tngo-app-readiness` | Historical TNGO native-readiness workspace; directory existence confirmed, not re-audited. Current integrated native files are under `mobile/` |
| `/srv/ammosync/workspaces/tngo-tv` | Preserved older baseline, `0c93064`, branch `migration-preserved` |
| `/srv/ammosync/workspaces/tngo-tv-linux` | Preserved older baseline, `0c93064`, branch `vps-preserved-baseline` |
| `/srv/ammosync/workspaces/tngo-tv-sites-v54` | Preserved older Sites baseline, `93f411a` |

Owner assignment is recorded in `/srv/ammosync/workspaces/ammosync-housekeeping-v51/docs/coordination/tngo-owners/OWNERSHIP.md`. Public Experience owns public presentation, Academy & Accounts owns learning/accounts, Studios & Operations owns non-Academy operations, and Central integrates shared surfaces and publishes. The current checkout has continued as the integrated build under the later handover and owner instructions. Reconcile that newer practice with the older assignment document before handing the project to another developer.

No unrelated AmmoSync or LOKD application source, storage or credentials are part of this report or the TNGO application.

## Where production data and video live

| Material | Location | What is verified and what is not |
| --- | --- | --- |
| Application records | Managed Cloudflare D1, binding `DB` | Schema is in Git; live rows are not. Current complete table/row counts were not obtained |
| Original/private media and stored objects | Managed Cloudflare R2, binding `BUCKET` | Historical original-presence and backup receipts exist. No fresh complete object listing or checksum audit was performed |
| Encoded video delivery | Cloudflare Stream | Public playback endpoints issue signed provider URLs. Video segments normally stream from the provider, not Google Drive or this Linux checkout |
| Static brand imagery/local assets | `public/`, packaged with the deployment | Tracked in source; these are distinct from private originals and encoded streams |
| Google Drive imports | Original import source only | Not permanent playback delivery. Strategy and specified Grayboe demand-letter exclusions remain mandatory |
| Recovery service source | `ops/systemd/`, recovery scripts in `scripts/` | Historical runbook describes installed copies under the operator's `~/.local/share/tngo-tv/recovery`. Current installed paths/service health were not independently checked |
| Backup evidence | Recovery handovers/receipts and historical encrypted archives | Receipt path `/home/ammosync/.codex/visualizations/2026/09/13/01a09bd1-d0db-75d2-9653-94ce20b75be0/TNGO-RECOVERY-VERIFIED.json` exists. Actual current encrypted archive location, freshness and separate key custody need reconciliation |

The operations configuration records a historical backup of 85 tables, 1,913 rows and 42 R2 objects totaling 5,007,112,923 bytes. These are **historical backup figures, not today's live inventory**. Off-host transfer and alert delivery are disabled in the tracked configuration, with destination, custody, retention, RPO/RTO and responsible operators unfilled. Current installed service state could differ and must be checked.

## What has been implemented

| Area | Work present | Evidence boundary and remaining work |
| --- | --- | --- |
| Public site | Home, Watch, Brands, Creators, Shooting Sports, navigation, age gate, legal/help, sitemap and responsive/error states | Source and extensive local checks; selected brand journeys tested live. This is not full site-wide live acceptance |
| Four brand mini-sites | Shared Grayboe/Hardy/POF/Archon presentation, official links/socials, About/Contact/Shop, selected shelves, photographs and library | Deployed. Real mobile/desktop navigation/search works in sampled journeys. Shop currently links to brand websites; no sales attribution or commission system |
| Brand curation | Up to three feature/instructional/customer-experience selections, optional updates and deduplication; managed selections override defaults | Implemented and locally tested. Customer experiences are selected public films, not a social upload system |
| Video playback | Public catalogue, signed playback endpoint, player controls, retry, alternative exports, permanent-page implementation | Deployed but **defective in real playback**. v107 is a partial fix; see repair list |
| Brand publication | Database-backed profiles, private drafts, reviewed publication and approved artwork projection | Source/local SQL and UI validation. Real operational approval chain still needs acceptance |
| Academy | Course authoring, programme/workshop/resource-guide structures, modules/lessons, media review, enrollment, paywalls, library and percentage progress | Integrated/deployed implementation. Real account-to-course-to-protected-video acceptance is not established by local fixtures. No current complete approved-course inventory was taken |
| Test commerce | Checkout and signed webhook processing, entitlement handling, duplicate events, full refund/dispute checks | Local integration coverage. Stripe remains test-only; actual provider lifecycle still needs acceptance. Exact-timecode persistent resume is not established; percentage progress is implemented |
| Accounts and devices | Clerk integration, sign-in/return paths, roles, account switching, owner device approval and activation recovery | Local fixes/tests present. Full hosted inbox/role/device acceptance remains open; native mobile integration is separate |
| Studios and media operations | Private ingest, resumable transfer, rights/review gates, recovery, homepage/partner editing, enquiries and scoped access | Extensive source/local transaction and UI checks; historical Drive import completed. Real new-upload, message delivery, recovery and role acceptance remain incomplete |
| Community foundation | Private member profiles and assisted central verification with expiry/revocation/audit | Deployed source with local evidence. No automated biometric/document assurance, public social participation or paid community activation |
| Short-form video | Private upload guidance, verified portrait eligibility, optional brand rail, viewer and paginated discovery | Deployed in v101/v102. Recorded public inventory had zero eligible short-form films; no real approved portrait journey has been accepted |
| Odoo integration | Operations/templates hub, learning structures, catalogue/CRM transport and consent-bound enquiry queue | Application release recorded in v90. Live bridge tokens, mappings/scheduler and actual delivery are not established; intake defaults off. This is not SSO or automatic social functionality |
| Legal/policy work | Public policy presentation, age gate and shared versioned acceptance-persistence service | Source scan finds acceptance-service exports but no app callers for the three shared presentation/submission/status functions. End-to-end mounting/enforcement and approved activation remain incomplete |
| Installable web/native | Web install/offline/update work; isolated Expo fixture and contracts | Local web checks and native exports documented. No accepted signed store-ready iOS/Android application; real native auth/API/content integration remains unfinished |
| Social infrastructure | Local room transport and feed-query prototype | Explicitly isolated under `prototypes/social/`; not production community transport or proof of 100,000-user capacity |

No logo development is part of this work. Existing branding remains. The owner-reference handover explicitly says no new logo finalists have been selected or applied.

## Confirmed defects and repairs needed

**Priority 1 — reliable video playback.** This is the immediate customer-facing blocker. In the baseline, Grayboe/POF/Archon native playback failed on a mismatched provider CORS response. v107 removes an unnecessary native-video CORS attribute; it does not repair the provider's HLS fetch path. Explicit HLS.js testing still returned a manifest network failure. A later real v107 Archon desktop trace starts at low resolution, switches to 1920-pixel video, reaches about 11.97 seconds with the buffer ending at 12 seconds, stalls, then resumes to about 15.8 seconds after more segments arrive. This confirms buffer exhaustion; it does not prove whether the root cause is rendition selection, segment delivery, network conditions or their interaction. The earlier zero-time stall remains historical evidence too.

Repair must address actual manifest/segment delivery and adaptive playback, preserve signed URLs and origin restrictions, and prove sustained playback, seek, pause/resume, switching and recovery across the affected films. A 200 manifest response, a catalogue “ready” label or one second of decoded media is insufficient. Do not attribute this to audience scale: no concurrency/capacity test established that explanation.

**Priority 1 — permanent film journeys.** All 35 videos in the last four-brand catalogue inspection had null permanent-page links: Grayboe 1, Hardy 21, POF 3, Archon 10. Active authorship disclosures were confirmed. Existing eligibility rules therefore point to missing/empty approved editorial metadata, but the exact editorial rows were not directly inspectable. Complete the existing review/approval workflow; do not fabricate titles/approvals or loosen privacy gates. Archon's 10 exports are grouped into four library cards, so card counts and asset counts differ.

**Priority 1 before paid or broad account launch — hosted account and learning acceptance.** Prove signup/verification/recovery, assigned and denied roles, course approval/enrollment, protected playback, persisted progress and actual Stripe test lifecycle. Preserve the documented limitation that an already issued video token can remain usable for up to two hours. Owner-only device approval does not establish learner TV pairing.

**Priority 1 before operational launch — delivery and recoverability.** Verify real brand-enquiry routing and failure recovery, fresh private upload-to-playback, recovery scheduling, an off-host backup/restore drill and alert receipt by a named operator. These checks need actual authorized test data and, for external messages, applicable message authorization. Existing runbooks and disabled configuration are not successful operational acceptance.

**Priority 2 — policy integration and configuration reconciliation.** Mount/verify versioned acceptance services and approved requirements, reconcile stale `tngotv.com` operational references with current `tngo.tv`, confirm GitHub mirror freshness and current deployed/installed operational source, and consolidate stale handovers into one active defect register. Do not change domains as an incidental cleanup.

## Features still requiring construction or activation

- General user reporting, investigation/reviewer actions and appeals are not a completed product. Existing editorial review is not a replacement for complaints and appeals.
- Creator allocation ledger, refund/share adjustments, payout onboarding and reconciliation are not implemented as a completed financial system. Proposed 9% partner commission and 5% customer benefit were exploratory; no activated tracking/payment promise follows.
- Public community/social participation, production real-time transport and automated person-verification assurance remain incomplete.
- Native mobile needs real auth/API adapters, protected content, signed builds, physical-device testing and store-policy decisions. Its fixture preview is not a functioning customer app.
- Live broadcast/destination logic exists, but actual authorized ingest/distribution/failure acceptance remains open. Mux/FFmpeg/4K alternatives are not active replacement infrastructure.
- Odoo bridge activation needs verified mappings, protected transport configuration and actual delivery acceptance; do not treat deployed dashboard code as an active bridge.
- Regional performance, sustained concurrency, real-device/browser coverage and restoration objectives remain unproven. No 100,000-user readiness claim is supported.

## What the testing proves

The latest required verifier passed **84 test files**, not 84 fully verified customer journeys. It covers local identity/configuration checks, compilation, lint, production build and automated tests using simulated bindings where appropriate. Historical reports sometimes count individual tests instead of files; those figures are not directly comparable.

The existing four-brand browser evidence verifies real navigation and a limited playback sample. Candidate tests mounted local player code into the real Site before publication; they are not post-deployment acceptance of every path. The latest longer trace confirms ongoing buffering on v107. Neither deployment success nor a green suite closes that defect.

No fresh full suite was run for this documentation-only audit. No new security certification, complete database inspection, physical mobile test, independent geographic measurement or full restore was performed.

## Recommended completion order

1. Fix playback first and record sustained real-provider results with timings, segment failures and browser/device conditions. Keep other feature additions out of that repair.
2. Complete editorial approvals and verify each brand card through its permanent film page and back to its library.
3. Accept one complete real account/Academy journey, then the Stripe test lifecycle if the paid track is in launch scope.
4. Verify enquiry delivery, media operations and current backups/alerts with named owners.
5. Finish policy enforcement and decide which unfinished social/mobile/financial features are excluded from the initial launch versus required before it.
6. Consolidate a single release candidate and evidence register; declare launch readiness only for journeys that pass with real dependencies.

## Evidence index

- Current release and partial playback repair: `docs/testing/HANDOFF-CP-BRAND-JOURNEYS.md`, `docs/testing/evidence/BRAND-JOURNEYS/publication.json`, `hosted.json`, `candidate-provider.json`, `candidate-provider-archon-recheck.json`, `hls-provider.json`, `validation.json`.
- Current brand build and scope: `docs/testing/HANDOFF-BRAND-MINI-SITES.md`, `HANDOFF-BUILD-CONTINUATION.md`, `HANDOFF-BRAND-PROFILES.md`.
- Academy/accounts: `docs/testing/FINISH-ACADEMY-HANDOFF.md`, `FINISH-ACADEMY-CONTRACTS.md`, `HANDOFF-INTEGRATED-RECOVERY.md`.
- Operations: `docs/testing/FINISH-STUDIOS-HANDOFF.md`, `FINISH-STUDIOS-DECISIONS.md`, `FINISH-STUDIOS-OPERATIONS.md`, `ops/studios-operations.json`.
- Community/short form: `docs/testing/HANDOFF-COMMUNITY-FOUNDATION.md`, `HANDOFF-COMMUNITY-VERIFICATION.md`, `HANDOFF-SOCIAL-INFRASTRUCTURE.md`, `HANDOFF-SHORT-FORM.md`, `HANDOFF-SHORT-FORM-DISCOVERY.md`.
- Odoo/learning release: `docs/testing/HANDOFF-CP-TNGO-ODOO-BRIDGE-20260925.md`, `HANDOFF-CP-LEARNING-RELEASE-20260925.md`; the later release supersedes the earlier bridge handover's “not released” statement.
- Mobile: `mobile/README.md`, `docs/app-readiness/APP-READINESS-HANDOFF.md`.
- Policy: `docs/testing/HANDOFF-CP-CENTRAL-PERSISTENCE-20260921.md` and current `lib/server/policy-acceptance.ts` call-site inspection.
- Source setup/media history: `docs/cloud-development.md`, `docs/media-inventory-20260911.md`, `docs/testing/CHECKPOINTS.md`.

Older source documents remain evidence of work at their own dates, not a guarantee of current live status. The report's priority is to retain completed work without labelling unfinished or unaccepted behavior as finished.
