# TNGO complete platform continuation handover

Prepared 4 October 2026 for the owner and next implementation task. This consolidates the previously incomplete handover, including the start of the social platform, its original product direction, implemented work, exact source destinations, evidence, unfinished work and dependencies. No further owner pastes are needed to recover the repository records included below.

This is a documentation checkpoint, not an implementation or launch acceptance checkpoint. Baseline is `cc86c1c` on `codex/tngo-integrated-recovery`, initially clean. Local source paths and saved evidence were inspected. Hosting, production accounts, Odoo configuration and provider state were not freshly queried. Historical results retain their original scope and date. No application tests were rerun, no production state changed and no feature was newly completed.

## Reading and destination rules

Repository root: `/srv/ammosync/workspaces/tngo-tv-current`. All application paths below are repository-relative and resolve under that root. The companion `HANDOFF-CP-COMPLETE-PLATFORM-20261004-FILES.csv` supplies the exact absolute destination of every tracked file at the baseline, plus its existence and Git blob identity. It excludes ignored secrets, generated dependencies and remote data. Original documents are reproduced in the source appendix so that the recipient does not need another paste or another conversation. Relative references inside those historical excerpts resolve against each excerpt's original file, not this assembled document.

The current summary takes precedence over stale release statements in the historical appendix. The brand corrective report remains authoritative for brand presentation. `AGENTS.md` and the latest owner instructions control publication and backup. Older requests for off-host recovery do not override the owner's VPS-only backup instruction. Future file destinations below are explicitly proposed and do not claim implemented features.

## Application identity and ownership

- Existing Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; preserve `.openai/hosting.json`, `DB`, `BUCKET` and `package-lock.json`.
- Latest recorded deployment: v107, source `c2c9b1a637867ce6be25eeecc0fc095ce8b3ed02`, environment revision 18. This is recorded evidence, not a new live check.
- Latest recorded public URL: https://tngo.tv; native URL: https://tngo-tv.zenas-capetown.chatgpt.site. `AGENTS.md` still names https://tngotv.com; reconcile before release, without incidental domain changes.
- Central Command chat: `01a09bd1-d0db-75d2-9653-94ce20b75be0`; owns shared contracts/migrations, integration, production publication and final acceptance.
- Public Experience workspace: `/srv/ammosync/workspaces/tngo-public-experience`, observed `e16e570`; owns public presentation.
- Studios & Operations workspace: `/srv/ammosync/workspaces/tngo-studios-operations`, observed `fdc97f8`; owns non-Academy Studio and media/operational workflows.
- Academy & Accounts was assigned this current workspace; later records use it as the integrated build. This ownership/history mismatch must be reconciled before cross-owner implementation; do not overwrite or reset another checkout.
- Other registered worktrees: `/srv/ammosync/workspaces/tngo-central-so4` at `3e3b09c`; `/srv/ammosync/workspaces/tngo-studio-team-readiness` at `b0780ed`; `/srv/ammosync/workspaces/tngo-odoo-app` at `013c1ee`. These older tips are not substitutes for the integrated baseline.
- Assignment source: `/srv/ammosync/workspaces/ammosync-housekeeping-v51/docs/coordination/tngo-owners/OWNERSHIP.md`. Only this coordination document is relevant; unrelated AmmoSync/LOKD source and infrastructure are excluded.

## Social platform origin and product requirements

The saved social investigation began 1 October 2026 against source `7b6caae`, live v97, in `docs/architecture/premium-community-phase.md`. It extends TNGO; it is not a replacement application. Its direction is a premium, video-led community around firearms, shooting sports, craftsmanship, training and responsible ownership.

TNGO sets one central moderation and appeals standard. Brands do not set independent participation policies or receive separate moderation systems. Account ownership restricts editing. Public display names need not reveal legal identity. Authentication, person verification, paid membership and enforcement status are four independent records; email verification, payment and a completed profile cannot grant personhood assurance.

TNGO owns profiles, content IDs, follows, blocks, durable discussions, policy receipts, moderation and entitlements. Provider adapters only deliver services. Approved writes should authenticate, check participation and room eligibility, moderate, persist a unique message, then deliver through a transactional outbox. Recovery uses durable cursors; deletion must propagate to connected clients and archives. Public projections must exclude email, provider subjects, legal identity and review evidence.

The planned initial feed is chronological followed-account content, with separately labelled editorial recommendations. Success measures are useful connections, returning members and constructive participation. There is no established 100,000-user capacity, no zero-bot guarantee and no completed public social network.

## Exact social progress and original ten-task sequence

| Original task | Actual progress | Remaining work |
| --- | --- | --- |
| 1 Private member foundation | Implemented; recorded deployment v98, `9e6114baa8327a6d7007164b333f5d42aa105837` | Real hosted account acceptance; eventual visibility/export/deletion work |
| 2 Person verification | Assisted private request/review/expiry/revocation and service audit implemented; v100, `a647aaf3d26aa9f7c59152ee2e7cee042872c9fc` | Assurance/provider choice, automated signed webhook/replay lifecycle if selected, real member acceptance |
| 3 Premium access | Planned; Academy Stripe test commerce is separate | Independent membership entitlement lifecycle, compatible billing and real test-mode acceptance |
| 4 Public identities | Planned; current profiles remain private | Opt-in visibility, safe projections, precise badges, central review, export/deletion |
| 5 Follow and block graph | Synthetic SQL/feed experiment only | Production records/API, blocks in both directions, limits/preferences, chronological following feed |
| 6 Recorded-video discussion | Planned | Durable replies, report/review/appeal workflow, policy receipts and eligibility enforcement |
| 7 Real-time prototype | Local Durable Object/SQLite experiment complete | Supported hosting, Centrifugo comparison, real authorization, sustained load/recovery/cost tests and transport selection |
| 8 Live events | Social chat/Q&A package planned; existing broadcast code is not its acceptance | Host Q&A, slow mode, room closure, moderated archives and player/replay timing |
| 9 Notifications and connections | Planned | In-app inbox/preferences/deduplication; requests/messaging only with block/report controls |
| 10 Premium pilot | Not run | Limited cohort, independent identity/membership checks, moderator workload, capacity and recovery; member uploads/groups afterward |

Owner steering on 2 October added investigation of Odoo for membership/verification operations and moved standard brand portrait video ahead of further premium entitlement work. Public naming was postponed. Use neutral “short-form video”; do not invent a Snaps/Shorts brand.

## Private profile and assisted verification details

Member destination: `/account/community`. Profile API: `/api/account/community-profile`. Verification API: `/api/account/community-verification`. Owner desk: `/studio/community-verification`; owner API: `/api/studio/community-verification`.

Profile: private display name of 2–50 characters; introduction up to 300; up to five distinct interests from shooting sports, precision shooting, clay target sports, hunting/conservation, history/collecting, design/craftsmanship, responsible ownership/training. Stable authenticated account ID is the key; display names are not unique handles or authorization IDs. Unknown fields, cross-account selection, oversized/cross-origin writes and stale versions are rejected.

Verification: members request private assisted review. Bound owners approve/reject/revoke and cannot review themselves. Approval requires completed-check confirmation, an opaque evidence reference and a future expiry. Expiry is derived on reads; rejected/revoked/expired members can reapply. Member responses omit reviewer identities and evidence references. No identity documents are uploaded or stored here. This does not implement automated document, biometric or uniqueness verification.

D1 batches couple status changes with audit history; optimistic versions reject competing changes. Audit is append-only through the application service, not tamper-proof against privileged raw SQL. Initial v99 failed migration 0041 with a SQL parsing error; the repaired migration and atomic prepared-statement approach were verified locally and published as v100. Do not revive the failed trigger SQL or mark v99 successful.

Exact implementation destinations:

- `app/account/community/page.tsx`, `profile-form.tsx`, `verification-panel.tsx`, `community.css`.
- `app/studio/community-verification/page.tsx`, `verification-desk.tsx`, `verification-desk.css`.
- `app/api/account/community-profile/route.ts`, `app/api/account/community-verification/route.ts`, `app/api/studio/community-verification/route.ts`.
- `lib/domain/community-profile.ts`, `lib/domain/community-verification.ts`.
- `lib/server/community-profile.ts`, `lib/server/community-verification.ts`.
- `db/schema.ts`, `drizzle/0040_community_member_profiles.sql`, `drizzle/0041_community_verification.sql`.
- `tests/community-profile.test.mjs`, `tests/community-verification.test.mjs`, `tests/community-verification-api.test.mjs`.
- `scripts/acceptance/community-profile.mjs`, `community-verification.mjs`, `community-verification-d1.mjs`.
- Evidence: `docs/testing/evidence/COMMUNITY-FOUNDATION/` and `docs/testing/evidence/COMMUNITY-VERIFICATION/`.

Recorded validation: foundation 81 test files; verification 83, plus actual SQLite/local D1 and fixture browser checks at 390/1440. These do not prove real hosted member reviews.

## Social transport and feed experiment

Exact source: `prototypes/social/room.ts`, `feed.sql`, `feed-query.sql`, `README.md`. Harness: `scripts/acceptance/social-infrastructure.mjs`. Evidence: `docs/testing/evidence/SOCIAL-INFRASTRUCTURE/prototype.json` and `verification.json`.

The prototype is isolated from the production Worker and routes. It has no production deployment command/configuration. It uses local Miniflare/workerd, SQLite-backed rooms and separate generated reader/publisher fixture credentials. WebSocket readers cannot publish. It covers ordered persisted events, room isolation, retry deduplication/conflicting retries, removal propagation, redacted reconnect history and process restart recovery.

Recorded local results: 100 clients × five broadcasts = 500/500 deliveries; 1,000 clients × five broadcasts = 5,000/5,000. Local all-recipient p95 was approximately 9.67ms and 80.10ms respectively, including harness effects. These are not Internet latency or supported production capacity. No 5,000-viewer test was completed.

Feed fixture: 2,000 members, 20,000 posts, 20,000 follows; 50 local queries; 20-item feeds with publication filtering, both-direction blocks and synthetic-ID cursors. Query p95 approximately 4.35ms locally. Combined author results still use a temporary sort B-tree. Production ordering must use publication timestamp plus ID; high follow-count/history tests and existing rights/access rules are required.

Keep Workers/D1/R2. D1 is a pilot candidate, PostgreSQL an alternative if measured limits justify it. Durable Objects is a local candidate; Centrifugo remains the open-source alternative. Neither is selected/deployed for members. Existing Sites support for Durable Objects, Queues and background resources was unverified; do not invent manifest bindings. A separately operated TNGO service is an evaluation option, not an approved deployment.

Before production: scoped expiring application sessions, real member eligibility, persistent moderated outbox, bounded request parsing, rate limits, credential rotation/revocation, reconnect/backpressure/slow-consumer handling, retention, observability, regional sustained load/bursts, moderation-outage behavior, failure recovery and cost measurement. Compare candidates under equivalent conditions. Run 5,000 viewers only after smaller tests and service limits permit it.

## Short-form implementation and exact destinations

Brand portrait rail/viewer deployed as v101 from `a33c082af89b9063a78ec1b05e4052e4503f4952`. Cross-brand discovery deployed as v102 from `548bc937f3dc35751e89de64fdd378a8b632cec5`. These feature deployments did not upload/approve/publish a real portrait film. The recorded pre-v102 catalogue had 35 public/playable assets and zero eligible shorts; that is historical inventory, not current playback acceptance.

Rules: exact trusted 9:16, recommended 1080×1920, positive duration no more than 180,000ms, upward duration rounding. Provider metadata must match current provider/asset identity. Browser claims and portrait poster images do not establish eligibility. Preserve signed readiness, rights, active manufacturer, official authorship, approved editorial and explicit release gates.

Brand rail selects three; a fourth replaces the oldest selection without deleting the older public film. Feature/instructional limits remain independently three each. Short/standard exports stay separately grouped. Empty rails disappear. One active player, touch swipe, keyboard previous/next and permanent film links retain history and publishing checks. Brand viewer is not a personalized recommendation feed.

Discovery `/watch/short-form` queries actual approved films across brands with channel filters and stable cursor pagination: page size 24, maximum scan 48, lookahead 49. No-store responses omit provider IDs, private routes and playback credentials. Selection readiness checks prevent an unapproved replacement from evicting an existing visible selection, including concurrent approval changes.

Exact destinations:

- `app/watch/short-form/page.tsx`, `discovery.tsx`, `discovery.css`; API `app/api/v1/short-form-videos/route.ts`.
- `app/manufacturers/short-form-rail.tsx`, `short-form-viewer.tsx`, `short-form.css`.
- Permanent page: `app/watch/films/[itemId]/page.tsx`; public route `/watch/films/<itemId>`.
- `lib/domain/short-form-video.ts`, `lib/server/short-form-video.ts`, `lib/server/cloudflare-stream.ts`.
- `app/brand-studio/`, `app/api/brand-studio/channels/[slug]/stream-uploads/`, `app/api/brand-studio/channels/[slug]/official-media/[mediaId]/library/route.ts`.
- `drizzle/0042_short_form_video.sql`, `drizzle/0043_short_form_discovery.sql`, `db/schema.ts`.
- `scripts/acceptance/brand-short-form.mjs`, `short-form-upload.mjs`, `short-form-d1.mjs`, `short-form-discovery.mjs`.
- `tests/short-form-discovery-api.test.mjs`; related brand/media tests are in the companion file index.
- Evidence: `docs/testing/evidence/SHORT-FORM/`, `docs/testing/evidence/SHORT-FORM-DISCOVERY/`.

Recorded validation: 83 then 84 application test files; actual component/SQL/local D1 checks; 390/1440 browser and four-width guide evidence. Required next acceptance: one authorized real portrait upload, processing, review, explicit publication, discovery/permanent-page playback and withdrawal. An empty approved catalogue must remain honestly empty.

## Odoo membership and verification starting point

Owner direction and proposed architecture are in `docs/architecture/odoo-community-and-shorts.md`. TNGO retains public experience and runtime participation enforcement. Odoo is proposed for member operations, commercial records and assisted-review administration. Existing Contacts/Sign/payment records must not automatically grant verified-person status.

Proposed custom modules `tngo_membership` and `tngo_identity_review` are not implemented by the recorded checkpoints. They need stable TNGO account/contact mapping, private request, method and evidence reference, reviewer/outcome, expiry/revocation, independent payment state and a versioned authenticated outbox with replay protection/reconciliation. Stale events and Odoo outages must not grant access. Keep identity documents out of public profiles and ordinary contact notes.

The recorded design requires read-only confirmation of actual hosting, version, plan, installed apps and API capability before choosing the integration. Historical architecture discusses Odoo Online/Odoo.sh, Custom API access, Sign assurance and Community/Enterprise licensing; those are dated research, not newly verified vendor guidance. No provider or plan purchase is authorized. Automated identity assurance and vendor suitability for the actual business/countries remain unresolved.

Existing catalogue/CRM/Academy transport is a different integration. It was released with learning v90 from `013c1eef27e48c3768c71afb4261955ad1e81419`; the earlier bridge handover's “not released” wording is superseded. Bridge tokens/intake were not activated by that release. Odoo forms may require a separate login; this is not SSO.

Exact application destinations: `app/studio/odoo/page.tsx`, `app/api/internal/odoo/catalog/route.ts`, `app/api/internal/odoo/enquiries/route.ts`, `app/api/studio/odoo-catalog/route.ts`, `app/api/studio/odoo-enquiries/route.ts`, `lib/server/odoo-bridge-auth.ts`, `odoo-bridge-body.ts`, `odoo-catalog.ts`, `odoo-catalog-store.ts`, `odoo-catalog.md`, `odoo-enquiry-delivery.ts`, `lib/server/odoo-academy-adapter/` and `lib/server/odoo-enquiry-source/`.

Separate existing TNGO package: `/srv/ammosync/workspaces/tngo-odoo-integration/integrations/odoo/bridge-service/README.md`; its directory exists. This path is outside the application repository. Do not assume it is deployed, scheduled or a membership bridge. Preserve its CRM journal and do not backfill brand enquiries without the required explicit routing and consent.

## Brand standard repairs and existing video blockers

No logo development. All current/future brands use ONE shared structure: same banner, identity, spacing, typography and tile sizes; existing logo/name/small gold verification bullet, website beneath and socials below; Watch Videos/About/Contact/Shop Now; Shop Now goes to the brand website. Three feature videos, optional three instructional videos, retained older library, optional user experiences and up to three news/launch/special tiles. No fabricated content.

All 14 corrective failures remain open: shared code mistaken for completed standard; oversized/guttered banner; upload/display mismatch; uncontrolled masonry; repeated banner photography; unsuitable video covers; export-style titles; outdated guide; fragmented/contradictory layout rules; insufficient visual acceptance; provider playback; permanent-page gaps; unverified contact delivery; unsupported completion claims. Full repair instructions and acceptance criteria are reproduced in the appendix.

Files: `app/manufacturers/[slug]/page.tsx`, `app/manufacturers/brand-channel-masthead.css`, `app/manufacturers/[slug]/official-channel.css`, `app/manufacturers/official-media-library.tsx`, `lib/domain/manufacturer-channels.ts`, `lib/server/founding-brand-channels.ts`, `app/brand-channel-guide/page.tsx`, `lib/domain/channel-studio.ts`, `app/brand-studio/brand-public-profile.tsx`, `app/brand-studio/channel-appearance.tsx`, `lib/server/brand-public-profiles.ts`, `app/api/brand-studio/channels/[slug]/artwork/route.ts` and `artwork/[slot]/route.ts`.

Templates: `public/studio/artwork-templates/channel_hero.svg`, `channel_hero_mobile.svg`, `film_thumbnail.svg`, `portrait_cover.svg`. Existing desktop upload 2560×1440 and mobile 1080×1920 conflict with recorded display geometry including mobile 4:3. Final dimensions/safe areas remain unresolved. Preserve compatibility with approved assets and do not silently crop or change media labels.

Public routes: `/manufacturers/grayboe-rifle-stocks`, `/manufacturers/hardy-rifles`, `/manufacturers/pof-usa`, `/manufacturers/archon-firearms`, `/brand-channel-guide`.

v107 removed an unnecessary native-video CORS attribute; provider origin restrictions/signed playback were retained. HLS.js manifest delivery remains failed in recorded evidence. A later Archon trace advanced then exhausted its buffer near 12 seconds and resumed; neither the earlier zero-time stall nor partial recovery closes sustained playback. No causal diagnosis or capacity claim is established.

The last recorded 35 missing permanent-page links comprised Grayboe 1, Hardy 21, POF 3, Archon 10. Archon's ten exports group into four library cards. Authorship was confirmed; missing approved editorial was inferred, not proven through direct editorial-row inspection. Complete existing approval, never fabricate or loosen publication gates.

## Other platform work that must remain in the handover

- Academy/accounts: existing authoring, enrollment, protected media, test commerce, progress and device/access implementation; actual hosted signup/recovery/role/course/provider/Stripe test lifecycle remains to be accepted. Percentage progress is not proof of exact-timecode resume. Issued playback-token lifetime has a documented access-revocation limitation.
- Studios/operations: private ingest, resumable transfers, rights/review, recovery, enquiries, homepage/partner administration exist; new real upload-to-playback, delivery/recovery and operational-role acceptance remain open.
- Policy: versioned receipt services exist; whole-application audit recorded missing application mounting/enforcement. Do not treat the service alone as complete participation acceptance.
- Financial/community: creator allocation ledger, refund/share adjustments, payout onboarding/reconciliation, public report/investigation/appeals and full public participation remain incomplete. The exploratory 9% partner commission/5% customer benefit is not activated.
- Broadcast: existing distribution code is not accepted social live events, real ingest/distribution resilience or 4K/100,000-user capacity. Mux/FFmpeg remain alternatives, not active replacements.
- Native: `mobile/` is an isolated Expo/React Native fixture with Catalogue/Watch/Library/Lesson/Account, synthetic accounts and bundled system-test media. `mobile/src/auth-preparation.tsx` and `transport.ts` are not mounted real authentication/API. No signed store-ready app, real account deletion, private-content integration, push service or offline video follows from exported bundles.
- Native next work: reviewed mobile bearer/API contract, real adapters/auth, entitlement/privacy/captions checks, authorized signed Android/iOS builds, physical-device acceptance and store/product decisions. Exact contract and operations records are included in the appendix.

## Data and backup destinations

Production records are D1 `DB`, original/private objects R2 `BUCKET`, encoded delivery Cloudflare Stream. Git contains schema/source, not their live contents. Google Drive is read-only import source, never permanent delivery; exclude `01. Strategy` and both Grayboe `Letter of Demand Edco Services (Pty) Ltd .pdf` files. Keep private imports, editorial approval and Stripe test-only.

Recorded verified source archive: `/home/ammosync/.codex/visualizations/2026/10/02/01a0fe31-e80a-7083-a5d2-ebe21ae534fd/tngo-vps-backup-20261002/source/TNGO-Source-Recovery-final.tar.gpg`. Receipt: `docs/testing/evidence/VPS-BACKUP-20261002/receipt.json`. Scope: 7,266 files, six worktrees, reachable history, local environment and v107 artifact; source snapshot `c5075d2`, before this handover. Recorded decrypted hashes and restored Git fsck passed. Key custody is private and not reproduced here.

Fresh production data capture was blocked in the earlier task by automatic approval review of temporary exporter activation/redeployment. Staged settings and authority were removed; no fresh live capture resulted. Existing September archives only received fresh integrity checks. The remaining operation is the specifically authorized expiring read-only exporter, same-version redeploy, VPS capture/restore verification, then revocation/redeploy. Current broad tool access does not establish owner authorization. VPS-only scope remains; do not add off-host requirements.

## Next checkpoints and exact output destinations

The existing brand continuation calls for one bounded coordinated presentation/artwork checkpoint covering failures 1–6 and 8–10; editorial/permanent pages, provider playback and contact delivery remain separate. Social requirements must be preserved while correcting the shared brand template. No instruction in this handover activates the remaining social roadmap automatically.

For social continuation, the latest recorded short-form next step is a real approved portrait journey; the parallel product dependency is read-only Odoo hosting/app inventory followed by a dedicated membership/verification contract. Premium entitlements, public identities, graph, discussions and production transport remain separate bounded tasks. Central assigns cross-owner social boundaries before implementation; no social owner is invented by this document.

Proposed future outputs (not implemented/created by this checkpoint):

| Checkpoint | Handoff destination | Evidence destination |
| --- | --- | --- |
| Brand standard | `docs/testing/HANDOFF-CP-BRAND-STANDARD-RECTIFICATION.md` | `docs/testing/evidence/BRAND-STANDARD-RECTIFICATION/` |
| Real short-form journey | `docs/testing/HANDOFF-CP-SHORT-FORM-REAL-JOURNEY.md` | `docs/testing/evidence/SHORT-FORM-REAL-JOURNEY/` |
| Odoo membership inventory/contract | `docs/testing/HANDOFF-CP-ODOO-MEMBERSHIP-CONTRACT.md` | `docs/testing/evidence/ODOO-MEMBERSHIP-CONTRACT/` |
| Hosted social transport evaluation | `docs/testing/HANDOFF-CP-SOCIAL-HOSTED-TRANSPORT.md` | `docs/testing/evidence/SOCIAL-HOSTED-TRANSPORT/` |

Use Node 22.13+ on Linux. Fresh checkout: `npm run install:ci` once. Application changes: `node scripts/cloud-verify.mjs`; preserve lockfile. The social prototype additionally runs `node scripts/acceptance/social-infrastructure.mjs`; the general suite does not run that experiment. Native checks run separately inside `mobile/` per its README.

Brand rendered acceptance: all four brands at 320/390/768/1440 widths, keyboard and 200% zoom; review identity/banner/buttons/cards/gallery/footer and faithful guide. Preserve media orientation and actual content. Distinguish local fixtures, real-provider tests and deployed evidence. Before requested release require current VPS backup scope/restore evidence, security checks, exact release identity and actual affected journeys. One checkpoint, one concise evidence-backed handoff, then stop for the next task.

## Consolidation evidence

The companion manifest `HANDOFF-CP-COMPLETE-PLATFORM-20261004-SOURCES.json` records source documents, baseline commit and content hashes. The file CSV lists exact baseline source destinations. Included source appendices are historical evidence, not newly passed checks or new authorization. This handover corrects the previous omission; it does not claim inaccessible historical chats were recovered or undocumented decisions were supplied by the owner.


## Complete source appendix

The following 18 source documents are reproduced in full. Their historical limits and superseded statements are resolved by the current summary above.


### Source 1 premium community phase

Original repository path: `docs/architecture/premium-community-phase.md`.

# TNGO premium community: platform investigation and implementation sequence

Investigated 1 October 2026 against baseline 7b6caae (live v97). This is an extension of the existing TNGO application, not a replacement platform.

## Product direction

A premium, video-led community connecting real people around firearms, shooting sports, craftsmanship, training and responsible ownership. TNGO sets one platform-wide policy and central enforcement/appeals process. Brands do not define their own moderation policies or receive separate review queues. Account ownership still restricts editing another account's content. Public display names need not reveal legal identity. Verification must describe the actual check; verified email, a payment or a completed profile does not prove personhood.

## What the code already supplies

| Area | Current evidence | Decision |
| --- | --- | --- |
| Application | package.json: React 19, Next-compatible routes through vinext/Vite; worker/index.ts deploys to Cloudflare | Extend current application and preserve deployment identity. |
| Accounts | lib/server/clerk-customer.ts authenticates Clerk subject and checks primary verified email; lib/server/customer-context.ts binds it to each request | Reuse stable accountUserId. Never key social identity by changeable email. No person-verification claim exists here. |
| Data | db/index.ts exposes D1 DB; db/schema.ts has content, channel teams, Academy and policy receipts | Add social tables incrementally. Channel team membership is not premium community membership. |
| Video | lib/server/cloudflare-stream.ts, recorded-video-playback.ts and worker Stream bindings | Keep current playback working. Mux remains a candidate, not an implemented replacement. |
| Media | R2 BUCKET and private import/publishing controls | Preserve originals and rights decisions. Keep member identity evidence out of public media. |
| Money | stripe-academy.ts and worker STRIPE_TEST_* bindings | Existing Academy test checkout is not a live premium membership system. |
| Policies | policy-acceptance.ts plus existing legal/community pages | Reuse revision receipts when final community participation terms are activated. Do not silently accept new terms. |
| Operations | Odoo adapters and enquiry delivery | Keep commercial/customer support integration separate from the social message delivery path. |
| Social | No member follow graph, live chat service, notification inbox or member-personhood workflow found in the reviewed schema and application paths | Build the core social records within TNGO. |

This was a source audit plus Site version check, not an audit of production secrets, identity-provider configuration or vendor account approvals.

## First delivered slice

/account/community and /api/account/community-profile provide a private display name, optional introduction and up to five standard interests. Migration 0040 stores profiles against authenticated account IDs with optimistic version checks. The API has no identity/status/payment/visibility grant fields and no target-account selector. It rejects unknown fields, stale edits, unauthenticated requests, cross-origin writes and oversized bodies. Nothing in this release publishes a member directory or opens conversations. Names are not unique handles and must never be used as authorization identifiers.

Identity documents are not collected. Profile data remains private to its account through this API. The eventual public-profile release must add explicit visibility controls, deletion/export integration and central moderation before publication.

## Proposed architecture

The TNGO application owns profiles, content IDs, follows, blocks, durable discussion records, policy receipts, moderation and membership entitlements. Delivery providers are adapters, not the owners of these records. Keep separate records for account authentication, person verification, premium access and enforcement status. None implies another.

A discussion references an existing TNGO video or event. A write authenticates the actor, checks current eligibility and room state, applies moderation, persists its result with a unique message ID, and sends approved events via a transactional outbox. Reconnect recovery uses durable cursors. Removal events reach clients and archive views. Public-safe member projections never include provider subjects, email, legal identity or verification evidence.

A first feed should be chronological content from followed accounts, with editorial recommendations separated and labelled. Premium value should be measured by useful connections, returning members and constructive participation, not raw posting volume.

## Transport decision

Centrifugo is the preferred open-source prototype: Apache 2.0, channel subscriptions, authenticated connections and reconnect history. It still needs a separately operated service; it is not a drop-in Cloudflare Worker. Durable long-term message storage and TNGO moderation stay in the application. See https://github.com/centrifugal/centrifugo.

Cloudflare Durable Objects is the alternative prototype because TNGO already uses Workers/D1/R2. Official documentation supports stateful chat and WebSockets: https://developers.cloudflare.com/durable-objects/ and https://developers.cloudflare.com/durable-objects/best-practices/websockets/. The inspected Worker has no Durable Object binding/class. Support in the existing Sites deployment must be demonstrated before adopting it. Do not add unsupported hosting-manifest fields. This is managed proprietary infrastructure, not a fully open-source stack.

Choose after the same measured test: 100/1,000/5,000 concurrent viewers, controlled traffic and bursts, reconnects, moderated-message deletion, one service failure and recovery. These are proposed test tiers, not proven capacity. Record p50/p95 latency, loss/duplication, CPU/memory, database writes, recovery time and projected cost. Final launch capacity follows the measured result and expected events.

## Verification and commercial provider decisions

Choose the assurance target first: uniqueness of a human participant, identity-document verification, or an invitation/assisted review programme have different guarantees and exclusion costs. Compare geographic coverage, liveness/spoof resistance, repeat-account detection, accessibility, privacy, redaction, pricing and false-rejection recovery. A badge must state its basis. Account security and reporting remain necessary after a successful check.

Stripe's Identity API illustrates separate document and selfie verification results: https://docs.stripe.com/api/identity/verification_reports. This is capability evidence only, not a vendor selection, deployment or endorsement for TNGO. Store only the provider reference, checked assurance, timestamps, expiry/revocation and outcome required for access; avoid duplicating raw identity documents in TNGO.

Provider compatibility remains unresolved for the actual legal entity, countries and business activities. Prepare one accurate description distinguishing editorial firearm media, instruction, memberships, sponsorships and any proposed physical-goods commerce. Assess video hosting, payments, verification and real-time services against it. Do not assume a successful test integration establishes acceptance. Stripe describes account-specific eligibility review at https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs?locale=en-GB. No approval request was sent, and Stripe remains test-only. The attempted Mux AUP URL did not resolve; no Mux content-policy clearance is claimed.

## Ten bounded implementation tasks

1. **Private member foundation (this checkpoint):** self-service profile, interest taxonomy, stable account mapping, private API, persistence/isolation/concurrency checks.
2. **Person verification:** assisted private request/review records, expiry, revocation and atomic audit implemented in the verification checkpoint. Automated provider/assurance selection and signed provider webhook/replay handling remain open. No self-issued badge or automated personhood claim.
3. **Premium access:** independent membership entitlements with explicit lifecycle; evaluate billing compatibility, keep test mode until explicit launch.
4. **Public member identities:** opt-in visibility, safe public projections, central review, export/deletion and precise badges. Confirm what browsing remains public.
5. **Follow/block graph:** member and channel following, block behaviour, private preference controls and anti-abuse limits; chronological following feed.
6. **Recorded-video discussions:** replies, reporting, moderation/appeals and policy receipts with one TNGO standard. Begin with existing approved videos.
7. **Real-time prototype:** compare Centrifugo and supported Durable Object deployment against the same failure/load/cost tests; choose one transport.
8. **Live events:** shared chat UI, host Q&A, slow mode, closure and moderated archives; account for player delay and replay timing.
9. **Notifications and connections:** in-app inbox, preferences and deduplication; connection requests and messaging require block/report controls before launch.
10. **Premium pilot:** invite a limited cohort, verify people and membership independently, measure moderator workload and technical capacity, exercise recovery, then decide launch scope. Member uploads/groups follow demonstrated operational readiness.

## Acceptance and remaining work

This checkpoint verifies only private profiles locally and the existing application regression suite. Browser fixtures render actual page/CSS/footer with simulated account API responses. SQLite tests execute the profile migration and real SQL with simulated authenticated contexts. They do not establish production Clerk access, person verification, payment acceptance, live-chat scale or zero-bot guarantees. Each next task must preserve one bounded checkpoint with evidence and handoff.


### Source 2 social infrastructure decision

Original repository path: `docs/architecture/social-infrastructure-decision.md`.

# Social infrastructure checkpoint

Baseline: fddd185, live Site v98. Scope: local runnable Cloudflare transport and relational feed prototype; production application unchanged.

## Decision after this checkpoint

Keep Cloudflare Workers, D1 and R2 as the existing foundation. Do not provision another database based on projected social features alone. D1 remains a candidate for the first bounded social pilot, subject to hosted concurrency/volume tests. PostgreSQL remains the alternative if measured query/writer limits or data growth justify it.

Durable Objects now has an executable local prototype and remains the Cloudflare-native transport candidate. Centrifugo remains the open-source alternative. No head-to-head comparison has been completed and neither transport is selected or deployed for members.

## Hosting investigation

- .openai/hosting.json declares the existing Site, DB and BUCKET only.
- vite.config.ts injects local D1/R2 bindings; worker/index.ts has no Durable Object class or namespace binding.
- build/sites-vite-plugin.ts packages hosting metadata and migrations; this is not evidence that arbitrary binding declarations are supported by the hosted publishing service.
- The inspected native Sites publishing/environment tool schemas do not expose provisioning of Durable Object namespaces, Queues or Hyperdrive. This means support is unverified through this workflow, not that Cloudflare lacks these products.
- Native Site inspection confirmed v98 at tngo.tv. No live infrastructure, access policy, environment values or production database contents were modified or queried for this experiment.

Before a hosted prototype, establish a supported binding/deployment route. If existing Site hosting cannot expose the needed resources, evaluate a separate TNGO-controlled real-time Worker/service with an authenticated application connection. Do not migrate the working Site merely to run the experiment.

## Implemented and tested

prototypes/social/room.ts uses a SQLite-backed object per room and hibernation-compatible WebSockets. Approved fixture events are persisted before broadcast. Reader credentials cannot grant publisher access by supplying a header. Message IDs deduplicate retries; conflicting retries are rejected. Removal emits an event and removes the original body from recovery history. A runtime restart proves persisted history survives process disposal/recreation.

scripts/acceptance/social-infrastructure.mjs runs the actual local workerd runtime through Miniflare. It tests 100 and 1,000 connected clients with five messages each and validates every expected delivery. There are no external viewers or actual user messages.

The local D1 experiment stores 2,000 member IDs, 20,000 posts and 20,000 follow edges. Indexed joins produce a 20-item feed with published-content filtering, blocks in both directions and stable synthetic-ID pagination. Both blocked authors are first shown to be candidates without the block filter, avoiding a vacuous assertion. Fifty queries collect local latency and the SQLite query plan.

The query plan uses indexes for follows, author/publication posts and blocks, but still sorts the combined followed-author result using a temporary B-tree. Test high-follow-count members and larger author histories before adopting this query shape for production; a precomputed inbox/feed may be warranted later.

Final measured timings are in ../testing/evidence/SOCIAL-INFRASTRUCTURE/prototype.json. They include local harness overhead and must not be advertised as Internet latency, supported audience size, cloud p95 or a cost estimate. Five broadcasts do not establish reliability under a sustained event, reconnection storm or backpressure. These tests do not replace real member authentication, verified-person eligibility or production content-access checks.

## Next acceptance work

1. Implement person-verification attestations separately from Clerk email verification and paid entitlement; choose the required assurance/provider first.
2. Confirm a supported hosting path for the real-time prototype and background jobs. Keep all prototype credentials local until replaced by scoped, expiring application-issued sessions.
3. Run hosted database and transport experiments at agreed peak workloads, then compare Centrifugo under the same conditions if self-hostability remains a selection priority.
4. Measure sustained traffic, bursts, recovery, slow consumers, moderation outages, regional latency, storage growth and projected billing. Include 5,000 viewers only after smaller tests and service limits permit it.
5. Integrate the selected transport with TNGO-owned persistent discussions and central moderation. No brand-specific policies or separate brand moderation systems.

## Primary references

- Cloudflare Durable Objects WebSocket example: https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/
- SQLite storage and transactions: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Centrifugo source: https://github.com/centrifugal/centrifugo

The first two were consulted during implementation. Prototype API types were checked against the installed Cloudflare workers types and Miniflare declarations.


### Source 3 odoo community and shorts

Original repository path: `docs/architecture/odoo-community-and-shorts.md`.

# Odoo community operations and brand Shorts

Owner direction, 2 October 2026: investigate Odoo as the foundation we can customise for premium verification and membership; add a YouTube Shorts / Instagram-style vertical video experience to brand pages. Odoo verification integration remains unimplemented. The standard short-form brand-video checkpoint is now implemented; see ../testing/HANDOFF-SHORT-FORM.md for scope and validation. The owner postponed public naming; use neutral short-form video wording.

## Odoo recommendation

Keep TNGO's Cloudflare application responsible for public video/social experience and participation enforcement. Use Odoo for member operations, recurring commercial records and assisted review workflows. Preserve the distinction between account authentication, identity assurance and paid entitlement.

- Contacts: person/company records mapped to a stable TNGO account ID; record type is not proof of identity. https://www.odoo.com/documentation/19.0/applications/essentials/contacts.html
- Membership / Partnership and Subscriptions: membership administration, renewals and invoicing. https://www.odoo.com/documentation/19.0/applications/sales/crm/optimize/member_partner_module.html and https://www.odoo.com/documentation/19.0/applications/sales/subscriptions.html
- Studio: staff forms, custom fields, automation and approval rules; a candidate for a pilot, with security-sensitive transitions implemented in tested code. https://www.odoo.com/documentation/19.0/applications/studio.html
- Sign: agreements and selected stronger signer authentication, not universal proof of personhood or uniqueness. Itsme coverage is regional; Aadhaar is India-specific. Official documentation warns that additional authentication is skipped when credits run out. Signed completion alone MUST NOT approve a TNGO verification. Require confirmed method evidence, account matching, validity and revocation handling. https://www.odoo.com/documentation/19.0/applications/productivity/sign/security_authentication.html

Odoo Online does not support custom modules; Odoo.sh supports our modules and dependencies. External API access on hosted plans requires Custom. Confirm the actual TNGO hosting, version, plan and installed apps before selecting JSON-2 (Odoo 19) or another supported integration. No account configuration was inspected and no purchase is authorised by this recommendation. Sources: https://www.odoo.com/documentation/19.0/administration/odoo_online.html, https://www.odoo.com/documentation/19.0/administration/odoo_sh/first_module.html, https://www.odoo.com/documentation/19.0/developer/reference/external_api.html

Proposed custom modules: tngo_membership and tngo_identity_review. Fields: stable account/contact mapping, private request, completed method, opaque evidence reference, reviewer, outcome, expiry/revocation and separate payment state. Deliver changes through a versioned authenticated outbox with replay protection and reconciliation. Keep raw identity documents out of general contact notes and public profiles. Do not allow an Odoo outage or stale event to grant access.

Existing patterns to reuse: lib/server/odoo-catalog.md (monotonic metadata bridge), lib/server/odoo-bridge-auth.ts (server authentication), lib/server/odoo-enquiry-delivery.ts (acknowledged outbox) and the Academy adapter's separation of informational metadata from native access. These are not existing person-verification integrations. Add a dedicated contract without altering catalogue/enquiry behaviour.

Community is LGPLv3; Enterprise requires appropriate licensing. Owning TNGO modules does not make Enterprise apps freely redistributable. https://www.odoo.com/documentation/19.0/th/legal/licenses.html

## Next build checkpoint: standard brand Shorts

Proposed standard: 9:16 vertical, recommended source 1080x1920, maximum three minutes for the first release. These are TNGO product choices. YouTube accepts square or vertical uploads up to three minutes; TNGO can be deliberately stricter to keep channel presentation consistent. https://support.google.com/youtube/answer/15424877?hl=en-EN

- Add a separate optional Shorts rail to the shared brand template. Hide it completely when there are no approved Shorts. Preserve existing three-featured/three-instructional limits.
- Open portrait cards into a vertical viewer: swipe on touch, accessible previous/next and keyboard controls on desktop, one active player, captions and sound control. Never play every card simultaneously.
- Give each Short a permanent URL and title; link back to its brand. Older Shorts stay available in that brand's public library after approved publication.
- Reuse the existing approved media records, upload/provider abstraction and native publishing controls. Validate actual width, height, duration and readiness from trusted media metadata; do not relabel landscape files as portrait or crop existing assets silently.
- Studio adds a clearly labelled Shorts workflow with private upload, processing, preview, review and publication states. Update the setup guide with exact dimensions, thumbnail ratio and title/caption requirements.
- Reserve cross-brand discovery, follows and member discussions for subsequent social checkpoints with their own access/moderation tests; the brand Shorts checkpoint must deliver a complete, usable brand viewing/upload flow without claiming those features exist.

Acceptance: real metadata validation, no fabricated content, optional empty-state disappearance, no duplicate card/video records, portrait layout at mobile/desktop widths, keyboard navigation, single playback, private/public boundaries, removal propagation and existing long-form regressions.


### Source 4 HANDOFF COMMUNITY FOUNDATION

Original repository path: `docs/testing/HANDOFF-COMMUNITY-FOUNDATION.md`.

# Premium community foundation

Scope: underlying platform source audit, architecture/ten-task sequence, and private account-owned community profiles. See ../architecture/premium-community-phase.md.

Implementation: migration0040, matching Drizzle schema, strict domain validation, account-context GET/PUT API, private account/community page, account entry link and safe sign-in return. Optimistic versioning prevents stale create/update overwrites. No identity grants, public directory, brand-defined policy, paid activation or chat provider deployment.

Evidence: evidence/COMMUNITY-FOUNDATION/browser.json and mobile/desktop screenshots. API tests use actual SQL to check account isolation, authentication, same-origin writes, request limits, invalid input and conflicts. Complete verification result is stored alongside browser evidence before release.

Next checkpoint: choose person-verification assurance and implement the attestation lifecycle with central rules; do not equate verified email with a verified person. Transport and commercial-provider decisions are recorded as open in the architecture report.

Full verifier passed: identity, type-check, lint (0 errors, 65 existing warnings), production build and all 81 test files. Mobile/desktop browser workflows passed. Publication receipt follows in the evidence directory.


### Source 5 HANDOFF COMMUNITY VERIFICATION

Original repository path: `docs/testing/HANDOFF-COMMUNITY-VERIFICATION.md`.

# Private community verification checkpoint

Builds on private profiles and the isolated social infrastructure prototype. Three fresh helpers implemented records, responsive member experience and independent authorization review; Central Command integrated the owner desk, API, schema and release.

Members can request private assisted identity review at /account/community. The central owner desk at /studio/community-verification supports approval, rejection and revocation, with paginated requests. Approval requires an opaque review reference, explicit completed-check confirmation and future expiry. Owners cannot review themselves. No identity documents are uploaded or stored by this workflow. This is assisted review, not automated document, biometric or uniqueness verification.

Migration 0041 adds private verification records and an audit appended by the service. D1 batch transactions make history atomic with status changes; optimistic versions reject conflicting requests and reviews. Expiry is derived on reads. Revoked, expired and rejected members can request another review. Routes require authenticated subjects, owner review requires bound owner membership, and writes require same-origin bounded JSON. Member responses exclude evidence references and reviewer identities.

Evidence: evidence/COMMUNITY-VERIFICATION. Database tests cover concurrent decisions, expiry, audit failure rollback, append-only service history, private projections and reaching/revoking a member after 100 requests. API tests cover real authorization/origin/body boundaries with controlled account contexts. Browser fixtures render actual components and shared CSS at 390/1440px, including approval requirements, errors/retries, pagination and revocation. Full-page profile regression also passed. These are isolated fixtures, not completed checks of real members.

Publication receipt is deployment.json in the evidence directory. No identity provider, paid membership or public social participation is activated. A completed profile, email verification and payment remain distinct from identity assurance.

Next bounded checkpoint, updated by owner: standard brand Shorts (vertical upload, optional brand rail, accessible viewer and library). See ../architecture/odoo-community-and-shorts.md. Investigate actual Odoo deployment read-only for membership/verification operations; independent premium entitlements remain subsequent work, keeping Stripe test-only. Automated verification provider/assurance selection and supported hosted real-time transport remain open; do not claim bot elimination or production transport capacity.

Pre-publication verification: Site identity, type-check, lint, production build and all 83 test files passed. Lint retains 65 existing warnings and no errors. Browser checks at both widths passed.

Release recovery: v99 failed with `incomplete input: SQLITE_ERROR` while applying the only new migration, 0041. Trigger-based audit SQL was replaced with separately prepared statements in an atomic D1 batch; earlier migrations remain unchanged. Audit rows have no application update/delete API, but privileged raw database access can edit them. This is not a database-level tamper-proof audit. See https://developers.cloudflare.com/d1/worker-api/d1-database/#batch for transaction semantics. Final validation and publication receipt supersede the initial failed attempt.

Recovery verification: complete cloud verifier passed again (83 test files). Actual local Miniflare/workerd D1 passed statement-split migration, idempotent retry, concurrent decisions, and rollback after an audit insert when the final mutation fails. Browser behavior is unchanged from the validated fixtures.

Published successfully as v100 from a647aaf3d26aa9f7c59152ee2e7cee042872c9fc. Native deployment succeeded; custom domain remains https://tngo.tv. The earlier v99 failure is retained in evidence.


### Source 6 HANDOFF SOCIAL INFRASTRUCTURE

Original repository path: `docs/testing/HANDOFF-SOCIAL-INFRASTRUCTURE.md`.

# Social infrastructure prototype

One bounded local infrastructure checkpoint following the owner's approval to move forward with cloud-based social architecture.

Read ../../prototypes/social/README.md and ../architecture/social-infrastructure-decision.md. The actual prototype is isolated from the application entrypoint and has no deploy command/configuration. Production remains v98.

Implemented: SQLite-backed room transport, separate fixture publisher/reader credentials, read-only WebSocket clients, ordered persisted events, retry deduplication, removal propagation/redacted recovery and runtime restart. Local load tiers:100/1,000 connections. Local D1 feed:2,000 members,20,000 posts,20,000 follows; filtering/blocking/pagination and query plans.

Evidence is in evidence/SOCIAL-INFRASTRUCTURE. Full verifier and the standalone runtime script are run separately; the 81-file application suite does not itself execute this transport experiment. No production capacity or identity-verification claim follows from these results.

Next: person-verification assurance/provider and attestation lifecycle, plus a supported hosted real-time binding path. Existing Sites tool schemas did not establish Durable Object provisioning support. Centrifugo/PostgreSQL comparisons and hosted load tests remain open; no production migration or provider activation is required to retain this completed checkpoint.

Final verification: full Site identity/type-check/lint/build/81 test files passed; standalone local runtime checks passed. Results include 5,000 deliveries for the 1,000-client tier. This closes the local checkpoint only.


### Source 7 README

Original repository path: `prototypes/social/README.md`.

# Isolated social infrastructure prototype

This folder is not imported by the production Worker or any app route. It is an executable design experiment, not a deployable community service. No production bindings, credentials, accounts or media are used.

Run from the repository root after the normal dependency installation:

```sh
node scripts/acceptance/social-infrastructure.mjs
```

The installed Miniflare/workerd runtime uses compatibility date 2026-05-22, the newest supported by this checkout's binary. A newer date was rejected during discovery; the production application's compatibility settings were not changed.

The harness compiles room.ts, creates local persistent SQLite-backed Durable Objects and a local D1 binding, and generates separate random reader and publisher credentials in memory. The Worker refuses requests unless the local-only flag, host and credential match. Only the authenticated publisher can create events; it supplies fixture content presumed approved. The caller's publisher marker is discarded. This demonstrates a transport boundary, not member authentication or moderation.

Tests cover room isolation, ordered delivery, duplicate retry, conflicting retry, read-only sockets, removal updates, redacted replay history, runtime restart, and broadcasts to 100/1,000 local clients. Five events per tier is a smoke/load experiment, not sustained capacity validation. Hibernation-compatible WebSockets are used, but eviction/hibernation billing and network failover are not measured.

The feed experiment uses 2,000 synthetic members, 20,000 posts and 20,000 follows (200 members each follow 100 authors). Fifty sequential local queries check publication filtering, outgoing/incoming blocks, and cursor pagination. Query plans are saved. IDs order the synthetic feed; production ordering must use a stable publication timestamp plus ID, and existing rights/access rules must be applied.

This is not ready for public use. Remaining work includes production hosting/bindings, member eligibility, moderation and appeals, bounded streaming request parsing, rate limits, credential/session lifecycle, durable publication/outbox integration, notification delivery, backpressure, retention, observability, regional load tests, sustained bursts and operational recovery. No verified-person or premium-membership claim is issued.

Evidence: docs/testing/evidence/SOCIAL-INFRASTRUCTURE/prototype.json.


### Source 8 HANDOFF SHORT FORM

Original repository path: `docs/testing/HANDOFF-SHORT-FORM.md`.

# Standard short-form brand video checkpoint

Continues verification v100. Owner asked to build the platform in earnest, with a vertical video experience on brand pages, and explicitly postponed public naming. UI uses neutral "Short-form video"; no Snaps/Shorts brand is established.

Implemented: optional standard brand rail with three selected portrait videos; a fourth replaces the oldest selection while retaining that approved video in the public library. Featured and instructional selections remain independent, three each. Format grouping keeps short/standard exports apart. Each short-form video uses its existing permanent film URL. The portrait viewer has one player, previous/next links, touch swipe and keyboard navigation; navigation reloads the approved film page, preserving publication checks and browser history. It is a brand-specific viewer, not a cross-brand recommendation feed.

Studio supports short-form upload guidance and local preflight, private processing and explicit format selection after provider verification. Original dimensions and media labels are preserved. The setup guide specifies 9:16, recommended1080x1920, up to3minutes, selection and publication steps. Public sections remain hidden without approved selections. Existing approved artwork is contained, never fabricated or silently cropped into a video frame.

Migration0042 adds the video_format column and provider-confirmed metadata keyed to the current asset/provider identity. Authenticated Stream status processing records valid dimensions/duration; browser claims cannot grant short-form eligibility. Exact9:16 and positive duration<=180000ms are checked at classification and public projection. Duration rounds upward to avoid accepting an over-limit video. Public projection still requires the existing rights, brand, editorial and playback checks. Trusted short-form duration replaces declared duration on the permanent page.

Evidence is in evidence/SHORT-FORM: actual component browser fixtures at390/1440, four guide widths, native playback recovery regression, upload preflight, actual SQLite service tests and local MiniflareD1 migration/state/classification tests. Fixtures do not import or publish real brand footage and do not call production video APIs. No real brand short-form release is claimed by the feature deployment.

Existing recordings need current provider metadata before short-form selection; direct-upload processing refresh retrieves it. Publication is still an explicit independent owner action. No identity provider, paid billing, mass public uploads or social interactions are activated.

Next bounded task: accept an owner-approved real portrait upload through processing/review/publication and playback, then build cross-brand short-form discovery. Continue the Odoo hosting/app inventory and dedicated membership/verification bridge separately. No name decision is needed for those technical steps.

Playback compatibility correction: new uploads/copies/recordings and the existing secure-on-reconcile path now use the canonical tngo.tv, legacy tngotv.com and exact native Site hostname, always with signed URLs. Ready direct uploads without trusted metadata no longer skip reconciliation. No provider account configuration or existing remote asset was mutated by development tools; corrections occur through the application's authorised upload/reconcile flow.

Provider schema was checked against https://developers.cloudflare.com/api/resources/stream/methods/get/ (input.width, input.height, duration). Local browser tests use explicit fixtures; no production end-to-end upload or paid provider operation was performed.

Final validation: full Site identity/type-check/lint/build and all83test files passed, with zero lint errors and66warnings. Mobile/desktop public, Studio and upload checks passed; guide passed four widths; all12existing native-player recovery cases passed. Publication receipt is evidence/SHORT-FORM/deployment.json.

Published successfully as v101 from a33c082af89b9063a78ec1b05e4052e4503f4952. Existing Site and bindings preserved; no real brand short-form video was selected or published by this task.


### Source 9 HANDOFF SHORT FORM DISCOVERY

Original repository path: `docs/testing/HANDOFF-SHORT-FORM-DISCOVERY.md`.

# Launch preparation: short-form discovery and selection readiness

Continues live v101. Owner explicitly asked for production launch preparation, not a demonstration site. Two fresh helpers implemented the discovery interface and independently audited/fixed publishing readiness; Central integrated API, queries, indexes, Studio and release.

Publication completed: v102, source commit `548bc937f3dc35751e89de64fdd378a8b632cec5`, succeeded on 2026-10-02. Exact saved-version and deployment identifiers are recorded in `evidence/SHORT-FORM-DISCOVERY/deployment.json`. The pre-release public catalogue reported 35 published/playable videos across four brands and zero eligible short-form videos; this is catalogue readiness, not end-to-end playback acceptance.

Delivered: /watch/short-form reads real approved database records across brands, with channel filtering, stable cursor pagination and a24-item page size. It uses permanent approved film links. Watch links to discovery and the portrait viewer links back. No invented films, metrics, likes or customer records. No public feature name was chosen.

The feed reuses the permanent film query/projection: verified active manufacturer, official authorship, latest approved editorial, explicit release, rights-cleared upload, signed ready Stream asset, current-provider trusted9:16 metadata and<=180second duration. Brand profile projection is resolved in one catalogue batch rather than once per film. Withdrawn profiles and excluded imported sources do not appear. A49-row lookahead and48-row maximum scan preserve cursor continuation even when filtered candidates fill an intermediate page. Responses have no provider IDs, private contact routes or signed playback credentials and use no-store.

A real launch defect was fixed: short-form selection previously could displace a visible selection before the replacement had cleared editorial/disclosure requirements, then disappear from the public page. Readiness now checks those requirements before save and in the atomic selection transaction. Studio distinguishes standard and short-form readiness and reports the remaining review requirement. Missing or concurrently changed approval cannot evict the existing selected video. Standard legacy videos and private format classification remain available.

Migration0043 adds discovery indexes only. Existingmedia rows and publication state are preserved. No remote brand content was uploaded, approved, selected or published by this task. Signed-in production ingest/review/playback remains a separate real-content acceptance step, not something established by mocked browser tests.

Validation: full cloud verifier,84test files, type-check, lint and production build passed. SQL tests cover60eligible records across three pages,50excluded candidates with continuation, all inherited playback exclusion gates, and withheld profiles. API tests cover validation, no-store, safe projection and failure redaction. Browser390/1440 covers actual discovery UI, filtered continuation, errors/retries, channel filters and Studio review gates. Evidence is in evidence/SHORT-FORM-DISCOVERY.

Production read-only baseline: Watch200; Brand Studio redirects anonymous users to sign-in; four public brand channels. Recent error-log query returned no events in its180-minute window (not proof of complete production health). Per-channel live content counts are saved separately. Publication receipt records the actual new release.

Next launch work: complete a real owner-approved portrait upload/review/playback receipt and resolve any content readiness gaps; continue Odoo membership/verification integration with the actual hosting/version inventory. No payment activation, blanket content release or social verification claim follows from this checkpoint.


### Source 10 HANDOFF CP TNGO ODOO WORKFLOWS 20260925

Original repository path: `docs/testing/HANDOFF-CP-TNGO-ODOO-WORKFLOWS-20260925.md`.

# TNGo application workflow build — 25 September 2026

This extends the existing TNGo application in a separate VPS Git worktree. The
live Odoo configuration is already installed; the application changes described
here are source candidates, not a production release.

## Source and ownership

- VPS worktree: `/srv/ammosync/workspaces/tngo-odoo-app`.
- Branch: `codex/odoo-workflow-integration-20260925`.
- Base: Central's `62671374f05bc57900dcdb216d401c9c3dcd46af`.
- Local editing mirror: `tngo-odoo-app/` in this workspace.
- Existing Academy and Central owner checkouts were not edited. Site identity,
  DB/BUCKET bindings, package lock and existing publication history are retained.

## Features connected in the application

`/studio/templates` is an owner-protected Operations workspace using the existing
Studio layout. Nine creator, brand and learning cards provide expandable writing
guidance. Creator/brand actions open the installed Odoo forms. Learning cards can
open Odoo or start the existing TNGo Course Studio. Six links lead to the scoped
Odoo production workboards. Odoo may require its own login; this is not SSO or
automatic cross-system synchronization.

Course Studio supports programme, workshop and resource-guide structures.
Choosing a structure previews four section headings without overwriting typed
course details. A successful explicit create saves the private course and four
empty draft modules in one database transaction. There are no supplied lessons,
media, enrollments, rights grants or automatic publication. The existing channel,
instructor, role, price and access checks still run. Invalid template identifiers
are rejected. Retry hashes include the chosen structure; the same retry cannot
create duplicate modules or silently switch templates.

The subsequent [catalogue and CRM bridge build](HANDOFF-CP-TNGO-ODOO-BRIDGE-20260925.md) completes the application transport/intake wiring described as outstanding below. This document records the earlier workflow checkpoint.

## Integration packages

| Package | Delivered | Remaining production work |
| --- | --- | --- |
| `studio-templates` | Nine shared, browser-safe descriptors and blank drafts; copied into the candidate app and used by the actual hub and course-create route | Release the validated application candidate through Central |
| `academy-adapter` | Native-course-preserving catalogue enrichment; explicit one-to-one mappings; freshness and visibility checks | Approved course mappings, private snapshot transport, app import and deployment |
| `enquiry-source` | Trusted committed SQL source with exact routing, consent, version, content hashes and linked audit checks | Integrate proposed evidence schema, explicit TNGo intake transaction and delivery worker |
| `crm-service` | Fixed-company Odoo export with durable creation checkpoint and reconciliation; optional blank country preserved | Connect eligible committed intake and review installed automations before activation |

No real enquiry was exported and no source migration was applied. Existing
manufacturer enquiries are not TNGo submissions and do not qualify automatically.
No Odoo API credential is present in browser code, local source or this receipt.

## Recorded-video interface

`lib/server/recorded-video-playback.ts` provides a typed, Stream-only playback
interface used by Academy. It inspects the exact provider asset and TNGo asset
metadata, requires ready and signed-only media, then uses the existing token
issuer and HLS URL builder. Unknown providers and unsigned references fail closed;
provider errors expose fixed codes only. Academy authorization SQL, manual review
identity, attached lesson checks, response shape and privacy headers are retained.

This is the first playback-specific part of the video queue, not a complete
multi-provider implementation. Intake, encoding, callbacks and recovery still
use their existing Stream paths. No Mux or FFmpeg adapter is enabled.

## Verification

- New application coverage: 26 tests passed for the actual course-create handler,
  migrated SQLite rollback/retry behavior, template registry and rendered hub.
- The existing form-preservation source check was updated to accept a braced
  success block; its four-test file passes. Browser verification separately checks
  the form behavior rather than relying on that source matcher alone.
- Full Odoo JavaScript suite on the VPS: 170 passed, zero failed, one Windows-only
  test skipped. Includes SQLite adapter/exporter integration and Linux storage.
- Final `node scripts/cloud-verify.mjs` on the VPS passed Site identity,
  TypeScript, lint, production build and **507/507 application tests**. Existing
  non-failing warnings concern the dependency's deprecated punycode module and
  large bundled chunks. Full log:
  `/srv/ammosync/workspaces/tngo-odoo-app/.sites-runtime/odoo-workflow-cloud-verify.log`.
- Provider coverage executes the real wrapper and Stream client with synthetic
  transport, plus actual Academy SQL against SQLite: wrong identity, stale
  review, unattached media, unknown provider, unsigned policy, encoding failure
  and denied learner access cannot issue playback. This does not prove hosted
  provider operation.
- Browser verification used actual hub and Course Studio components on a
  loopback-only VPS harness, through an SSH tunnel, with synthetic owner/session
  and in-memory create responses. The actual create handler was verified
  separately by the migrated-SQL tests. Confirmed nine cards, expandable
  programme guidance, template deep link, selected programme outline, switching
  to workshop without losing title/summary, retained data after an injected 503,
  successful retry, reset after success, one draft course and four empty modules
  with zero lessons. At 390px both hub and course outline had no horizontal
  overflow. No live application records were saved by these browser checks.
- Reproduce the synthetic preview with
  `node scripts/acceptance/workflow-template-preview.mjs` from the VPS checkout;
  it binds only `127.0.0.1:5197`. It is a verification tool, not the hosted app.

## Video continuation

The [video build queue](../transition/VIDEO-INFRASTRUCTURE-BUILD-QUEUE-20260925.md) maps existing
private uploads, verified originals, processing, manual review and protected
playback. It distinguishes implemented source from unverified hosted operation.
The first playback interface is now implemented as described above. The next
source work is provider-independent derivative identity and protected originals
for Academy, followed by one optional recorded-video pilot. Mux, FFmpeg and
live-event capacity remain separate infrastructure work;
no provider account or paid capacity is activated by this candidate.


### Source 11 HANDOFF CP TNGO ODOO BRIDGE 20260925

Original repository path: `docs/testing/HANDOFF-CP-TNGO-ODOO-BRIDGE-20260925.md`.

# TNGo catalogue and CRM bridge — 25 September 2026

This candidate extends the existing application with `/studio/odoo`, explicit
TNGo advertising intake at `/advertise`, and private machine endpoints for the
VPS catalogue/CRM bridge. It has not been released or activated.

The owner dashboard shows catalogue freshness, explicit mapping issues, native
published Academy courses, eligible pending enquiries and held jobs. Restricted
or stale Odoo details are withheld. Existing Academy publication, entitlement,
progress and playback remain authoritative; public Academy readers are unchanged.

Advertising submissions require explicit TNGo routing and consent. The enquiry,
linked evidence/audits and metadata-only outbox job commit atomically. Same-key
retries return the existing receipt. Existing manufacturer enquiries are not
backfilled or automatically exported. The page uses the existing age gate.

The machine endpoints use separate tokens and fixed TNGo scope. Catalogue writes
use strict metadata validation, a 4 MiB limit, R2 conditional writes and exact
sequence replay. CRM delivery reads fresh source/audit/consent, then acknowledges
the exact version/digest/lead receipt transactionally. Queue selection excludes
known ineligible jobs and duplicates before the limit; held jobs are not marked
delivered. The existing VPS exporter retains durable creation checkpoints and
reconciliation for uncertain outcomes.

## Shared surfaces for Central integration

- Additive migration `drizzle/0036_tngo_enquiry_routing.sql`, `db/schema.ts` and
  `drizzle/meta/_journal.json`. Reconcile the migration number if Central advances.
- `cloudflare-env.d.ts`: optional `TNGO_ODOO_CATALOG_TOKEN`,
  `TNGO_ODOO_CRM_TOKEN`, `TNGO_ODOO_CRM_INTAKE_ENABLED`.
- Studio navigation and the advertising link on the manufacturers page.
- New routes/helpers/tests and extended synthetic workflow preview.

Site identity, existing DB/BUCKET bindings, package lock and owner checkouts were
preserved. Branch: `codex/odoo-workflow-integration-20260925`, based on Central
`62671374f05bc57900dcdb216d401c9c3dcd46af`.

## Validation

`node scripts/cloud-verify.mjs` passed identity, TypeScript, lint, production build
and **542 tests** on the VPS. Existing non-failing warnings remain. The full Odoo
JavaScript suite passed **204 tests**, with two expected platform skips, using
`TNGO_TEST_APP_DIR=/srv/ammosync/workspaces/tngo-odoo-app`. Actual app handlers,
SQLite, R2 contract and bridge/exporter clients ran against synthetic transports.

Browser checks used actual components with disclosed synthetic owner/API fixtures:
unavailable intake, failed-submit retention, retry receipt/reset, desktop and
390px form/dashboard, fresh/restricted/stale/missing/error catalogue and held/error
queue states. No live records were saved. Preview and SSH tunnel were stopped.

## Release configuration

The VPS package is at
`/srv/ammosync/workspaces/tngo-odoo-integration/integrations/odoo/bridge-service`.
Its README contains manual commands and recovery rules. No scheduler is installed.
Review/apply migration 0036 in the existing release workflow, retain private R2
storage, provision independent 64-character lowercase hex tokens using protected
secret entry, and select a serving origin that does not redirect. Token files on
the VPS are intended at `~/.tngo-odoo/bridge/catalog-token` and `enquiries-token`;
they are separate from the existing protected Odoo key. No new tokens were created
or read during this build. Intake defaults off and requires its flag to equal
`true` plus valid schema/platform-channel configuration.

Approve actual course mappings, review Odoo service permissions/automations and
perform controlled acceptance before enabling production intake/delivery. Preserve
the existing CRM journal across all workers. No provider changes or video capacity
were activated. Continue from the existing video infrastructure build queue.


### Source 12 HANDOFF CP LEARNING RELEASE 20260925

Original repository path: `docs/testing/HANDOFF-CP-LEARNING-RELEASE-20260925.md`.

# Learning release — 25 September 2026

Owner deployment authorization relayed by task01a0d5d8-1054-7e53-aa75-11d9b2421801: “Let us deploy, I want to see the learning product.” Central fast-forwarded cleanly from62671374f05bc57900dcdb216d401c9c3dcd46af to the exact candidate013c1eef27e48c3768c71afb4261955ad1e81419. Other owner checkouts were not modified.

**Production v90 succeeded** through the native Sites hosting workflow.

- Project: appgprj_6a8c3d1418188191a3467d4d3b44d2b5.
- Saved version: appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_5080f065b1388191abaecbbc40398b09.
- Source:013c1eef27e48c3768c71afb4261955ad1e81419.
- Deployment: appgdep_6ab649bbb6308191961a79ee3c0872ee.
- Native status:succeeded, failure_message:null, env_set_revision:18.
- Native completion:2026-09-25T10:15:59.558103Z.
- Native deployment URL:https://tngo-tv.zenas-capetown.chatgpt.site; custom domain:https://tngo.tv.
- Prior rollback version:v89. Database migrations are additive and are not undone by an application rollback.

Central independently ran node scripts/cloud-verify.mjs on Node22.22.1: Site identity, TypeScript, lint, production build and542/542 tests passed. Evidence: evidence/learning-release-20260925/cloud-verify.log. Existing candidate integration/browser evidence is retained in its handoffs; no additional browser or real-account acceptance is claimed.

Migration0036_tngo_enquiry_routing.sql and the matching journal were confirmed inside the saved deployment archive. Sites documents migration application/recording before Worker upload; native deployment succeeded without migration errors, so that standard migration phase completed. No separate manual migration or backfill was run. Independent table/ledger inspection was not available: the native database overview returned only the first50 alphabetic tables; the local Cloudflare account did not expose this managed Site database. Do not represent this as an independent SQL-ledger verification.

Learning URLs:
- https://tngo.tv/academy
- https://tngo.tv/course-studio?template=academy-programme
- https://tngo.tv/studio/templates
- https://tngo.tv/studio/odoo

Studio URLs retain existing authorized-account protections. Programme/workshop/resource-guide creation produces private draft structures; no lessons, courses, entitlements or media were fabricated/published. Current branding/logo, audience, Site identity, DB/BUCKET and existing test-only payment/provider boundaries remain. Bridge tokens were not provisioned; CRM intake/machine bridge remain disabled by default. No Odoo credential was read or copied.


### Source 13 HANDOFF BRAND STANDARD RECTIFICATION

Original repository path: `docs/testing/HANDOFF-BRAND-STANDARD-RECTIFICATION.md`.

# Corrective handover: one standard brand page

Date: 2 October 2026. Owner requested a saved report of the failures, the assistant's statements, and actionable repair instructions. This is the authoritative continuation for brand-template correction; it supersedes conflicting presentation advice in earlier handovers. No logo development.

## Owner's requirement

One standardised customer-facing page for ALL brands, including the four originals: Grayboe, Hardy, POF USA and Archon. Same banner proportions, identity structure, typography, spacing, navigation, buttons and tile dimensions. Brand assets, factual information, links and content vary; layout does not. Empty optional sections disappear. No per-brand custom theme or layout. The owner must not have to inspect unfinished work repeatedly to discover basic defects.

Required identity: logo, name, small gold bullet verification mark; website link beneath; social icons underneath. Buttons: Watch Videos, About, Contact, Shop Now. Shop Now opens the brand website for now. Feature Videos and Instructional Videos allow up to three each; unused instructional section is absent. Older public videos remain in the library. User Experiences and up to three news/launch/special tiles are optional; do not invent content.

## Assistant statements preserved from this conversation

These quotations are included so the owner does not need to copy them. They acknowledge defects; they are NOT evidence that repairs have occurred.

> Yes—this is the current shared template, and it does **not meet the standard you requested**. I was wrong to present it as finished.
>
> The screenshots show the problems clearly:
>
> - An oversized banner with black side gutters pushes the brand identity and controls below the screen.
> - Uneven photo columns dominate the page.
> - The same photograph appears in the banner and gallery.
> - The page prioritises photographs over the brand information and videos.
>
> The shared template needs a compact, consistently proportioned banner; brand identity and buttons immediately beneath it; then Feature Videos, optional Instructional Videos and User Experiences. Photography should be a secondary, consistently sized gallery.
>
> That correction belongs in the **single shared template across all four brands**. Passing code tests did not establish that the design was acceptable.

> **The template and instructions exist, but they do not agree with each other or fully reflect your requirements.** The implementation became the standard without a properly resolved visual specification. That is the failure.

> **The system can therefore accept artwork prepared to its own instructions and still display it badly. That is a template problem, not a brand submission problem.**

> **Brands are being given asset instructions without a faithful preview of the page those assets will produce.**

> You said **one standardised page for every brand**. I failed to enforce that.
>
> Every brand gets the same banner dimensions, layout, typography, spacing, buttons and tile sizes. Only their logo, information, links and content change. Unused optional sections disappear.
>
> The four original brands must follow that exact template too. The setup guide must describe that same template precisely. **No bespoke layouts or exceptions.**

> The Hardy screenshots show the same failure: portrait artwork squeezed into landscape video cards, awkward titles such as “Class Hardy Why Hardy Reel,” and oversized photographs dominating the page.
>
> I called this finished when it wasn’t. **One shared template is not enough unless the artwork, titles and sizing consistently meet that template.** That responsibility was mine, and you should not have had to catch it.

## Evidence and source locations

Owner screenshots in this conversation:

- `Screenshot 2026-10-02 135148.png` and `Screenshot 2026-10-02 135138.png`: POF banner with broad dark side areas and oversized masonry photography; banner photograph repeats in the gallery.
- `Screenshot 2026-10-02 135434.png` and `Screenshot 2026-10-02 135424.png`: Hardy feature cards with portrait artwork in landscape frames, awkward titles, and tall uneven photography.

These images are conversation attachments, not copied repository assets. Their Windows paths are not portable. The textual findings here remain usable without the owner's laptop. Existing repository screenshot evidence is under `docs/testing/evidence/BRAND-MINI-SITES/` and `BRAND-JOURNEYS/`; do not mislabel it as the owner's screenshots.

Implementation:

- `app/manufacturers/[slug]/page.tsx`: shared page composition and identity/actions.
- `app/manufacturers/brand-channel-masthead.css`: banner, identity, cards, gallery and responsive styling.
- `app/manufacturers/official-media-library.tsx`: content shelves, playback and photographs.
- `lib/domain/manufacturer-channels.ts`: founding-brand configuration.
- `lib/server/founding-brand-channels.ts`: public brand data resolution.
- `app/brand-channel-guide/page.tsx`: public setup instructions, at `/brand-channel-guide`.
- `lib/domain/channel-studio.ts`: `CHANNEL_ARTWORK_SPECS`.
- `public/studio/artwork-templates/`: downloadable SVG artwork canvases.
- `app/brand-studio/brand-public-profile.tsx`: profile editing.

Current written required artwork: logo 1800×600, safe area 1620×420, transparent PNG up to 4 MiB; desktop banner 2560×1440, safe area 2304×1152, JPG/WebP/PNG up to 10 MiB; mobile banner 1080×1920, safe area 864×1344, JPG/WebP/PNG up to 8 MiB. These are existing values, not approval of their suitability.

Actual banner CSS uses desktop height `clamp(260px, 38vw, 520px)`, tablet `clamp(230px, 48vw, 430px)`, mobile 4:3, and `object-fit: contain`. The portrait mobile input and landscape mobile display are inconsistent. Gallery CSS changes the grid to natural-height columns (3/2/1); images can dominate vertically. Video preview frames are 16:9 with contained artwork. The guide preview still says “Official brand channel” and “Films & photographs” and does not faithfully show the actual identity/actions or the newer optional content setup.

## Failure register and rectification tasks

1. **Treated shared code as proof of a standardised finished page.** Establish one explicit visual contract covering every section and responsive breakpoint. Implement it through shared components/tokens with no brand-specific geometry. Acceptance: compare all four at identical viewports; structural measurements match wherever the same section is populated.

2. **Published an oversized banner with side gutters and poor information hierarchy.** Replace the contradictory sizing rules with one defined desktop and mobile banner treatment. Prepare authentic source artwork for those frames; do not stretch or fabricate images. Acceptance: the banner occupies its specified frame and brand identity/actions follow immediately without excessive empty space. Do not silently change published artwork or content approval.

3. **Upload instructions do not match display geometry.** Update the specification, upload validation, SVG templates, existing-asset compatibility and guide together. Record upload dimensions, display ratio, safe area, formats and limits distinctly. Acceptance: a file prepared using each supplied template produces the documented result. Do not strand existing approved assets when changing validation.

4. **Used an uncontrolled masonry photo gallery.** Replace it with consistent bounded preview tiles and a usable full-image view, retaining original image orientation and files. Acceptance: portrait and landscape photos have the same preview-frame dimensions at a given breakpoint; full originals remain viewable without distortion. No long portrait images stretching the channel layout.

5. **Repeated the banner image in the gallery.** Curate/deduplicate homepage photography against its banner and repeated assets using stable media identity where possible. Acceptance: POF's repeated banner photograph no longer occupies a second homepage slot. Do not delete original media from the library.

6. **Used poorly suited artwork in video tiles.** Audit the actual video orientation separately from its current poster. Select legitimate landscape covers or real video frames for landscape cards; use the established portrait section for genuinely eligible portrait short-form content. A portrait poster alone is NOT proof that the video is portrait. Acceptance: consistent previews with recognisable subjects, no distortion, and truthful media type/orientation. Do not crop the actual film to fix its thumbnail.

7. **Allowed internal/export-style titles onto public cards.** Review every displayed title across all four brands, including “Class Hardy Why Hardy Reel” and “Project X Carbon Hunter 25 Seconds.” Use source-supported editorial titles through the existing approval workflow, retaining source filenames privately. Acceptance: readable factual public titles, no invented claims and no accidental duplicate films created by renaming versions.

8. **Did not keep the guide aligned with the implementation.** Replace the outdated illustrative structure with a faithful representation of the shared page. Explain website/social links, the four actions, video selection limits, retained library, User Experiences and optional update tiles. Acceptance: each instruction maps to an actual Studio control and the resulting public behaviour. No custom layout options.

9. **Left rules fragmented across successive handovers and CSS overrides.** Consolidate the active layout specification and remove contradictory overridden layout rules as part of the implementation. Preserve historical evidence, but clearly mark superseded instructions. Acceptance: a new developer and a new brand can identify one current specification without reconstructing the conversation.

10. **Presented passing tests and prior screenshot checks as sufficient quality assurance.** Add focused visual/functional acceptance of the actual four-brand output and review it before returning work. Acceptance: 320/390/768/1440 widths, keyboard interaction and 200% zoom checked; compare banner, identity, button row, video cards, gallery and footer. Describe whether evidence is local, mocked, real provider or deployed. “All tests pass” must not be used as a substitute for visual review.

11. **Left provider playback failures open.** Existing v107 work improved native playback but did not close Archon desktop buffering or HLS.js provider delivery. Diagnose using current real-provider evidence without weakening origin/security restrictions. Acceptance: required supported browsers load, advance, pause/resume and seek real approved films. Preserve signed playback and publication boundaries.

12. **Permanent watch-page journeys remain incomplete.** Prior inspection recorded 35 public videos with null permanent-page links; missing approved editorial metadata was an inference, not a fully inspected database diagnosis. Verify the actual cause and complete the existing editorial process. Acceptance: eligible approved films have usable permanent pages; private/unapproved items remain inaccessible.

13. **Contact delivery was not verified.** Check form validation, routing, persistence and failure handling in a separate bounded checkpoint; external test messages require applicable explicit authorisation. Acceptance: a controlled test proves the intended route and recovery without exposing recipient details.

14. **Reported completion too confidently and made the owner repeat requirements.** Keep this register current, distinguish implementation from acceptance, and report unresolved issues explicitly. Do not ask the owner to catch obvious defects. Acceptance: every claimed repair has evidence; no “finished”, “launch-ready” or “all browsers working” claim exceeds that evidence.

## Implementation order and ownership

First bounded checkpoint: tasks 1–6 and 8–10 as the coordinated shared presentation/artwork contract, scoped to a reviewable candidate; carry title/data approval dependencies explicitly. Public Experience owns brand presentation; Studios & Operations owns Studio/media workflows; Central Command integrates shared changes and manages publication. Read the current ownership assignment before editing; do not write across another owner's checkout. Do not create four independent designs.

Follow with bounded editorial/title/permanent-page work and the open real-provider playback repair, preserving already completed work. Contact delivery is its own checkpoint. If a single presentation checkpoint becomes too broad, split by dependency while retaining ONE shared specification; do not publish mutually inconsistent guide/Studio/public-page states.

For application changes run `node scripts/cloud-verify.mjs` on Node 22.13+ and appropriate focused checks. Before requested deployment, follow the current AGENTS requirement for a current VPS backup, security checks, deployment verification and real affected-journey acceptance. Record source versus live-data backup scope and restore evidence separately. A successful publish receipt is not readiness evidence. Do not introduce an off-host backup requirement.

## Baseline and safeguards

At report creation, HEAD was `cc358bc` and working tree clean. Other tasks have advanced this repository; recheck before implementation and preserve their work. Latest recorded release is v107, source `c2c9b1a637867ce6be25eeecc0fc095ce8b3ed02`; this report did not requery hosting. Read `HANDOFF-CP-BRAND-JOURNEYS.md`, `HANDOFF-VPS-BACKUP-20261002.md` and `docs/audits/2026-10-02/TNGO-STATUS-REPORT.md` for additional evidence and dependencies.

Existing Site `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; preserve manifest, DB, BUCKET, history and package-lock. Keep Stripe test-only, imports private by default and publication approvals intact. Do not fabricate client media, claims, testimonials or social content. Shop Now remains the brand website; proposed 9% commission/5% discount is not an activated service. No logo development or replacement in this continuation.

This task saves documentation only. No listed defect was repaired, no application tests were rerun, and no deployment occurred. The owner is not being asked to copy this report or reconstruct earlier statements.

## Paste into the next build task

Read `docs/testing/HANDOFF-BRAND-STANDARD-RECTIFICATION.md` first. Implement ONE standard brand page for all four originals and future brands, with matching artwork specifications, Studio behaviour and setup instructions. Start the bounded shared presentation checkpoint from its failure register; preserve concurrent work and publication safeguards. Exclude logo development. Verify real rendered results before reporting completion and save evidence for every claimed repair. Carry unresolved playback, editorial and contact gates forward explicitly.


### Source 14 HANDOFF CP BRAND JOURNEYS

Original repository path: `docs/testing/HANDOFF-CP-BRAND-JOURNEYS.md`.

# Brand journeys and native playback — 2 October 2026

Continued here at the owner's explicit request, from build-only handover and clean `cc3e283`. Existing Site remains `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; opening workflow verified the same source. Baseline was public v106 at https://tngo.tv. No logo development.

## Fixed

Removed the unnecessary `crossOrigin="anonymous"` attribute from the public library video element. Real hosted Grayboe, POF and Archon playback failed because a provider manifest returned `Access-Control-Allow-Origin: https://videodelivery.net` rather than the requesting Site origin. Native video does not need CORS access for ordinary playback. The candidate plays those signed streams without that attribute; HLS.js still uses its normal CORS fetches. No signed-token, origin restriction, provider configuration, publication gate or data change.

## Evidence

`evidence/BRAND-JOURNEYS/` separates deployed baseline, local candidate with real provider, and isolated fixtures. No signed URLs or credentials are saved.

- `hosted.json`: all four brand journeys at 390/1440, actual public Site. Watch Videos anchors, library navigation, displayed-title search and clear filters work; no horizontal overflow. Hardy plays; Grayboe/POF/Archon fail on the baseline. Archon's 10 versions remain in four grouped library cards. Empty instructional/customer-story sections stay hidden.
- `candidate-provider.json`: local candidate library mounted into the real Site, unchanged hosted CSS, actual public catalogue and provider. All four mobile films and three desktop films advance beyond one second; Archon desktop buffers without advancing in the first run. This is not deployed-candidate evidence or a physical mobile-device check.
- `candidate-provider-archon-recheck.json`: bounded repeat confirms Archon desktop still buffers at zero; this remains an open playback acceptance issue.
- `native-regression.json`: actual component with a local MP4 and two intercepted origins; mismatched CORS header reproduces the delivery condition. Native playback, pause/resume and close pass at 390/1440.
- `hls-provider.json`: explicitly exercised installed HLS.js against the real public POF provider; manifest load fails. This browser compatibility gate remains open.
- Required `node scripts/cloud-verify.mjs`: identity, type-check, lint, production build and all 84 test files pass on Node 22.22.1. Added acceptance scripts separately lint clean. See `validation.json`.

## Remaining launch gates

1. Browsers requiring HLS.js still need working provider CORS. Inspect provider delivery with Central Command; do not remove origin restrictions or proxy signed media as an unreviewed workaround. Native playback success does not close all-browser acceptance.
2. All 35 public videos across these brands currently have null permanent-page links. Live read-only disclosure inspection confirms active official authorship for all four brands; catalogue gating therefore points to missing/empty approved editorial metadata. Complete the existing editorial review/approval flow before expecting permanent watch pages. No approval was fabricated or bypassed. Editorial table was not available in the connector's returned overview, so its exact row state was not directly inspected.
3. Actual enquiry delivery remains a separate checkpoint; no external messages were sent. No claim of platform launch readiness.

## Release and next work

Published as v107 on 2 October 2026 after the owner explicitly approved deployment in this chat. The supported Site workflow pushed and packaged validated source `c2c9b1a637867ce6be25eeecc0fc095ce8b3ed02`; native deployment returned `succeeded`, retaining environment revision 18 and public audience. Receipt: `evidence/BRAND-JOURNEYS/publication.json`. This supersedes the earlier authorization block. Deployment confirmation does not close the playback/editorial gates above; candidate-provider evidence was collected before publication, not as a fresh live-v107 acceptance run.

Git author identity was absent; checkpoint uses a per-command Codex author identity, with no global Git configuration change. The final checkpoint commit contains this handoff and all listed evidence.

Next bounded work: resolve open Archon desktop and HLS provider delivery issues for required-browser acceptance. Complete approved editorial metadata/permanent-page journeys through the existing review flow. Retain the separate brand enquiry delivery checkpoint. Keep Stripe test-only and all imports private by default.


### Source 15 HANDOFF VPS BACKUP 20261002

Original repository path: `docs/testing/HANDOFF-VPS-BACKUP-20261002.md`.

# TNGO VPS backup checkpoint

Owner clarified that deployment includes securing the site, backup and verified readiness, then explicitly limited this work to VPS backup. No off-host work is authorized or required for this checkpoint. That instruction is now recorded in AGENTS.md.

Completed: fresh encrypted source backup of 7,266 files, six TNGO worktrees, all reachable repository history, local private environment files and the v107 build archive. Integrated source snapshot is c5075d2. AES256 archive is 652,655,085 bytes; decrypted file hashes all match; restored Git bundle clone and git fsck pass. Encryption key is stored separately in a private sibling directory on the same VPS, never in source or logs. Task-created plaintext staging/restore copies and failed interim archives were removed after verification.

Archive: `/home/ammosync/.codex/visualizations/2026/10/02/01a0fe31-e80a-7083-a5d2-ebe21ae534fd/tngo-vps-backup-20261002/source/TNGO-Source-Recovery-final.tar.gpg`.

Receipt: `evidence/VPS-BACKUP-20261002/receipt.json`. Independent fresh SHA256 checks confirm the existing September 14 application/database/media, provider and source archives still match their original receipts. That is integrity verification of older backups, not fresh production data capture.

Fresh production capture is blocked. Existing production backup endpoint is disabled and requires three temporary, expiring settings plus redeploying the same saved v107 to activate. Settings were staged, but automatic approval review rejected deployment because it interpreted VPS-local backup authorization as excluding production configuration/redeployment. Both calls' deployment state was reconciled; no new deployment was recorded. All three staged settings were then removed. Stored revision is20 with the original18 keys restored; current deployment remains v107 using revision18. No production data was exported or modified. Backup control token files were removed.

Required permission to complete the fresh data backup: temporarily enable the existing expiring read-only exporter, redeploy the same v107, capture and restore-verify database/media on this VPS, then remove its settings and redeploy v107 to revoke access. No content publication, provider activation, domain/access-policy change or billing action is included.

The source-only backup does not close live-data recovery, buffering, security or customer-journey acceptance. No new full suite was required for this documentation-only checkpoint; the existing backup endpoint's focused tests pass. Current report and earlier playback repair remain the next readiness work after the capture permission is resolved.


### Source 16 TNGO STATUS REPORT

Original repository path: `docs/audits/2026-10-02/TNGO-STATUS-REPORT.md`.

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


### Source 17 APP READINESS HANDOFF

Original repository path: `docs/app-readiness/APP-READINESS-HANDOFF.md`.

# TNGO app-readiness handoff — 14 September 2026

**The five-point local engineering package is complete for Central review. Installed-device, native-binary, hosted/provider and store readiness remain open.** Central retains integration, release and final hosted acceptance. No further numbered fixture checkpoint is created.

## Source and integration

Workspace: `/srv/ammosync/workspaces/ammosync-housekeeping-v51/tngo-app-readiness`.
Branch: `codex/app-readiness-20260914`.
Implementation/evidence commit: **`6bc607b5823d8ac97f2cf2eb82e16a3f065f5ae5`**.
Baseline: `bde42766c2b89f7dfe8d825784d4ae30fe6948c5` (Central shared-finish commit, now released as v83; initial v82 was reconciled).
The following documentation-only commit contains this handoff; the coordination `APP-READINESS-RECEIPT.json` pins the final branch tip. All prior Public/Academy/Studios commits and existing backup receipts are preserved. Independent clone/worktree metadata avoids changing another owner's checkout. No push or merge was performed.

Central can fetch this local branch into its integration checkout and review the diff against the baseline. Integrate the entire branch rather than replaying older owner packages. Shared surfaces are **`app/layout.tsx`** (Apple icon and lifecycle/help entry), **`tsconfig.json`**, **`eslint.config.mjs`** (separate native project checks), **`.gitignore`**, existing **`public/manifest.webmanifest`**, and the older manifest assertion in **`tests/version-29-brand-studio.test.mjs`**. No shared recovery/navigation/text fix was redone. Root package/lockfile, worker/auth/API code, schema/migrations and hosting bindings remain unchanged; hashes prove this in [validation.json](evidence/validation.json).

## Five-point disposition

1. **Workspace/contract:** selected Expo/React Native against Capacitor/TWA/native alternatives; inventory and exact viewer/learner route/API mapping in [CONTRACT.md](CONTRACT.md). Existing viewer bearer tokens are paired-device tokens; browser cookie/origin protections are preserved. Mobile/v1 is a proposed explicit integration boundary, not an implemented server API. Library currently has no JSON endpoint. Provider and business inputs are named separately from technical defaults.
2. **Installable web:** approved existing logo derivatives192/512/maskable/Apple180; stable manifest ID/scope; `/install` instructions and supported-event install control. Generic static `/offline` plus four icons are the only cached resources. No API/auth/course/private/media/OAuth cache or write replay. Worker updates wait until all controlled windows close. Built-worker/privacy/offline/two-window/draft/actual video checks pass. Physical installation and real Clerk logout remain pending.
3. **Native foundation:** isolated Expo56/RN0.85.3 screens for Catalogue, Watch, Library, Lesson and Account with native stack, test captions, connection/retry states, percentage progress and memory/session clearing. Synthetic accounts and bundled existing system-test media are explicitly labelled. Prepared Clerk4.6.6 system-browser/secure-cache module and typed bearer transport are unmounted; no real provider configuration exists. Native iOS/Android Hermes bundles and generated projects are available locally; no IPA/APK was built or native UI launched on a device/simulator. Fixture captions are inline, outside native fullscreen; final media needs reviewed embedded tracks.
4. **Store/operations:** [STORE-OPERATIONS.md](STORE-OPERATIONS.md) provides identifiers, pinned build/signing/CI plan, resolved SDK inventory, privacy/deletion map, age/territory/review/support materials, official-policy sources, actual brand-enquiry/link/UGC journey audit and commerce alternatives. It does not select owner commerce policy. No provider settings or store submissions changed.
5. **Validation/finite handback:** results below, source/bundle hashes, physical/TestFlight/Play scripts and exact inputs are retained. [DEVICE-ACCEPTANCE.md](DEVICE-ACCEPTANCE.md) distinguishes web/native/hosted evidence, including the account-specific Play12-testers/14-continuous-days gate and TestFlight expiry/review requirements. Applicability depends on the publisher account; no testing period was performed here.

## Executed validation

| Command / evidence | Result and limit |
| --- | --- |
| `node scripts/cloud-verify.mjs` | Site identity, types, lint, production build and **437/437 tests across56 files passed**. Full lint69 warnings/0errors; one new unused harness import was subsequently removed and final focused lint is clean. Existing warnings remain. |
| `TNGO_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/acceptance/app-install-built.mjs` | **31 built Chromium checks pass**; fresh built Worker and real SW behind a loopback proxy. MIME/dimensions/styles, generic offline/reconnect, denial preservation, synthetic account-switch cache probes and waiting update preserve draft/video. Owns ports5197/5198. |
| `npm ci` in mobile (this run used the populated offline cache) | Clean native lockfile install passed without peer-check bypass. |
| `npm run typecheck`; `node tests/contracts.test.mjs`; `npx expo install --check` in mobile | Types pass, **7 contract tests pass**, SDK dependencies up to date. Tests cover account scope, offline writes, malformed data, token isolation and late-response disposal. |
| `npm run export`; `npm run prebuild` in mobile | iOS/Android Hermes exports pass; both native projects generate from pinned `expo-template-bare-minimum@56.0.35`. No signing/compilation claim. |
| `expo run:android`; `expo run:ios` attempts | Blocked before compilation: Android SDK/adb absent; iOS requires macOS. Evidence retained; not marked passed. |
| Final npm audit |29 moderate dependency paths across three root advisories;0high/critical. Review/remediation remains a release gate, not a clean-security claim. |

[Evidence/validation manifest](evidence/validation.json) hashes every changed source and protects unchanged auth/hosting surfaces. Final native bundle SHA256 values (ignored local export artifacts, not signed binaries):

- `mobile/dist/_expo/static/js/android/index-ea04f97a69461e97d4b6a492657c4bf9.hbc`: `a298ba03d4574a2e3ea924e4a9cda1a33ba530b96f8c40514abb3c0ee46ba2a4`
- `mobile/dist/_expo/static/js/ios/index-f009d387866bb3bbe120a98277522937.hbc`: `bd05c00798ccfb407da72a21bb4216aaf85e3c3c772b016188f3b1aafce685e0`

[Validation notes](VALIDATION-NOTES.md) preserve failures and fixes: canonical offline redirect, activation timing, awaited cache misses, stale built CSS, temporary quota, Expo template mismatch and React peer resolution. Local D1 is unseeded; homepage partner/social APIs return missing-table500s while public pages render existing empty/error states. Reconnect evidence establishes return to the network page, not populated hosted data. No real private-account/HTTP-media-cache or physical acceptance is inferred from synthetic probes.

## Remaining gates and smallest next actions

- **Central:** review/merge the narrow shared files plus isolated mobile project, then validate/release the combined web candidate using Central's existing authority. This task did not deploy. A receipt is saved for coordination; no Central acknowledgement is claimed.
- **Central + Academy/provider holder:** supply the designated mobile publishable key, Native API/provider/callback receipts and approved bearer claim contract; implement reviewed mobile API adapters without changing web CSRF policy. Then wire the prepared client and perform real account/entitlement/privacy tests. Native sign-in, deletion and live content are currently unconnected.
- **Build/test owner:** provide authorized Android SDK/JDK and macOS/Xcode or hosted-build access, confirm identifiers/signing custody and supported OS floor, produce signed internal builds and execute the physical script. Current generated core iOS floor16.4 can rise with the Clerk plugin; do not promise device support from project generation.
- **Product/content/legal/operator:** choose territories/ages and consumption-only versus store billing; nominate rights-cleared content/captions; supply retention/deletion and support/report/block/appeal decisions. Audit full firearms-related enquiry/link/content journeys before inclusion. Current native fixture excludes dealer/enquiry/purchase/Studio paths.
- **Dependency/release owner:** assess29 moderate audit paths and compatible fixes before native distribution; complete real caption/fullscreen, accessibility, offline/upgrade and account-switch evidence. Hosted OAuth/private media, actual deletion, UGC enforcement, applicable paid-track and off-host recovery gates from Central remain open.

No imports, resets, production-data mutations, publication, real enquiries/messages, charges, deployment, provider settings changes or store submission occurred. Local engineering ownership is handed back as this finite package; integration and release remain with Central.


### Source 18 README

Original repository path: `mobile/README.md`.

# TNGO native foundation

This is an isolated Expo/React Native **fixture preview**, not a store-ready app. Catalogue, Watch, Library, Lesson and Account use synthetic accounts and bundled existing TNGO system-test media. Data resets on account change or restart. Native Clerk/API preparation is not mounted; no server keys or real private content are bundled.

From this directory with Node22.13+:

```sh
npm ci
npm run typecheck
npm test
npm run export
npm run prebuild
npm run android
# macOS with authorized Xcode/provisioning only:
npm run ios
```

Use a development build; Expo Go is not the acceptance target. Exports create JavaScript/Hermes bundles, not signed IPA/APK files. Generated native projects are ignored/reproducible. See `../docs/app-readiness/CONTRACT.md`, `STORE-OPERATIONS.md` and `DEVICE-ACCEPTANCE.md` for architecture, missing mobile auth/API contract, custody and real-device gates. The eventual native adapter must supply reviewed embedded caption tracks; fixture VTT text is inline and does not appear inside native fullscreen.

No offline videos, push campaigns, charges, migration controls, production mode or store-submit script. The fixture account screen cannot delete a real account. Do not enable production access by setting an environment variable: integration needs explicit server adapters and provider receipts first.
