# TNGO checkpoint — dedicated destinations, 12 September 2026

## Start here

Continue the existing TNGO application in `/srv/ammosync/workspaces/tngo-tv-current`. Read AGENTS.md first. This checkpoint supersedes the PAUSED status and outstanding implementation items in `docs/TNGO-THREAD-HANDOFF-20260912.md`; that file remains useful historical context.

Owner resumed the corrections, asked for less narration, and explicitly granted permission for all work. Do not ask again for setup or publication permission already given. Environment-enforced approvals may still be required; group related operations where possible. At each milestone save a durable handoff and move to a new task. In this session task-creation tools were unavailable (inspection/read/rename tools existed, but no create_thread or fork_thread), so no new task was created. Do not claim otherwise.

## Milestone delivered

- `/shooting-sports`: dedicated public homepage, channel trailer placeholder, planned competition/people/expert formats, event and story contributions, brand partnerships, Watch and Get PRS Ready routes. Programming remains explicitly in development; no invented broadcasts, competitors, sponsors or event dates.
- `/creators`: substantial public homepage for filmmakers, instructors and brands; real Channel Studio and Course Studio destinations; joining steps; rights, commercial arrangements and editorial separation. Existing contributor access remains invitation/role controlled. Public enquiries use existing mailto addresses; no email was sent.
- Homepage: restored creator offering, brand benefits, proposed website-embedding explanation and editorial commitments; gateways lead to the two real destinations. Retained current Carbon Hunter player, official channels, Academy, Origin and partner slots. Hunting programming now explicitly labelled in development.
- Primary navigation links directly to both pages and indicates the current page.
- Retained established broadcast typeface/palette; no new fabricated imagery. Shooting Sports uses the existing honest pending-player treatment.
- Embedding is described as proposed, not a working self-service integration. No percentage revenue promises reinstated. Live payments remain closed.

Development source commits: `689c008` and `8c56ae3`. Documentation checkpoint commits follow; they are not new production releases.

## Actual release

- Existing Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`.
- Public domain: https://tngotv.com.
- Native URL returned by successful deployment: https://tngo-tv.zenas-capetown.chatgpt.site.
- Version **70**, environment revision **14**.
- Version ID: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_7140feb6b3b8819180566d2df41e3fc6`.
- Deployment: `appgdep_6aa5a9deccf08191893f8e817c8bc324`, succeeded `2026-09-12T19:37:27.607915+00:00`.
- Native source: `74dbc772429dfac2339f449d41c9bd37a1daeb2a`.
- Development and native release source trees compared byte-for-byte through Git tree listings and matched. Existing native history fast-forwarded normally; no reset or force push.
- Archive: `/tmp/tngo-destinations-release.tar.gz`, SHA-256 `866226f6b4bbfd2da9fa94e3228d8e340b20c36dfaeae66180559978e9ef97e9`.
- D1 DB, R2 BUCKET, hosting identity, audience, authentication and billing configuration preserved.

## Verification and evidence

- Final `node scripts/cloud-verify.mjs` passed identity, typecheck, lint, production build and the complete 41-file suite. Existing lint warnings remain; zero errors. Log `/tmp/tngo-destinations-verify.log`.
- Local Chromium at 1440px and 390px: homepage and both destinations return 200; correct navigation and active-page state; no horizontal overflow. Screenshots inspected. This is desktop browser emulation, not physical-device acceptance.
- Local creator links reach `/sign-in?return_to=%2Fchannel-studio` and `/sign-in?return_to=%2Fcourse-studio` anonymously. Shooting Sports → Get PRS Ready renders the correct announced course.
- Found a vinext client navigation failure while testing Studio links (blank body, unchanged source URL). New destination pages use full-document anchors; a documented ESLint exception preserves that verified behavior. Do not casually replace them with client transitions without browser acceptance.
- Script: `scripts/acceptance/destinations.mjs`, supply `TNGO_PLAYWRIGHT_MODULE`, preview at `127.0.0.1:5173`; optional `TNGO_EVIDENCE_DIR`. Existing browser install `/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs`, local libraries `/tmp/tngo-browser-libs/root/usr/lib/x86_64-linux-gnu`. No credentials needed. Preview stopped after publication.
- Durable evidence: `docs/evidence/20260912/destinations/checks.json` and `public-checks.json`. Screenshots: `/tmp/tngo-destination-evidence/` (temporary, not durable).
- Live public HTTP: homepage and both destinations 200, expected links and restored homepage IDs present. Both Studio destinations redirect anonymous visitors to sign-in with the correct return path and return 200. A default Python HTTP user agent returned 403; curl with a browser user agent returned the verified public pages.
- No repeated 40-film audit or new private upload/provider reservations. No new authenticated Studio acceptance or live playback claim in this milestone.

## Next checkpoint

Owner review of the three public pages is still outstanding. Implementation and release are complete, but do not claim the owner accepted the design. Carry forward any owner corrections as the next bounded milestone; do not invent another redesign or restart completed backend work.

Older unresolved dependencies remain: physical-device acceptance, actual approved Academy trailers/course media, unconnected automated content classification, legal/operator/geographic coverage and final commercial terms. Preserve human review and private defaults; Stripe stays test-only. Do not fabricate completion of those independent milestones.

Suggested next-task instruction: Read `docs/TNGO-THREAD-HANDOFF-20260912-DESTINATIONS.md` and AGENTS.md. Version 70 is live. Continue from the owner's next corrections; do not rebuild or redeploy this completed milestone unchanged.
