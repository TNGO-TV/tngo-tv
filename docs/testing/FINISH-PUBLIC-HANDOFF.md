# Public Experience — five-point finishing handover

**Verdict: not ready for unrestricted public invited testing.** Local discovery/enquiry/player journeys are ready for Central review, with two demonstrated usability fixes validated. Shared recovery/navigation/text-resize defects, approved policy inputs and hosted/provider/physical acceptance remain open. Central may choose a restricted read-only tester scope explicitly; this package does not grant publication or close those gates.

## Baseline and integration

Read Central's current-release record, fresh-backup handoff, ownership assignment and CP6-V. Fast-forwarded Public from `568121a` to released v81 `49b84525c00ff458186bf6206ef0a19895511541`; no reset or cross-owner edits. Central's v81 release includes all earlier Public work, Academy AA18 and Studios SO20. Do not replay the old pending public chain against `0b56c0b`: that older integration candidate has been superseded.

Local implementation/evidence commit: **`cb61198`** (`Finish public caption controls and enlarged sports layout with acceptance evidence`). A subsequent documentation-only commit contains this handover and the final shared performance observation; use the branch's final documentation commit after `cb61198`. No push, integration, deployment, provider change, real enquiry/message, import or production content/data mutation was performed. Central retains integration and release.

## All five assignment points

1. **Baseline and finite closeout completed.** `FINISH-PUBLIC-CLOSEOUT.md` classifies each remaining item as a defect, missing capability or acceptance gap, with owner and disposition. Existing passing evidence is credited below, not relabelled as a fresh run.
2. **Discovery and enquiry completed locally.** Homepage → Brands → Hardy → Watch, Creators film → Watch and Shooting Sports → home pass at 1440/390px. Enquiry checks cover native required/email validation, visible labelled consent, keyboard order/submit, disabled pending and repeated-Enter suppression, contract/body, failure retention, unchanged idempotency key on retry, successful receipt/reset, and narrow layout. All POSTs were intercepted; no API/persistence/consent change or real delivery claim.
3. **Player and accessibility completed within local scope.** Added keyboard-operable English caption visibility control using the existing five-cue VTT, checked track mode toggles and truthful absence of library caption tracks. Checked real local MP4 playback, fullscreen state/focus, delayed loading, pending media, synthetic error/retry, Escape and exact-trigger focus restoration. Named controls, focus outline and doubled-text controls fit both widths. Fixed Shooting Sports programming-grid overflow at 200% simulated text: 453px document width at 390px becomes 390px. No media assets or language labels changed. Physical acceptance remains below.
4. **Presentation review and measurements completed; shared actions handed over.** Normal widths and noindex pass on six routes. The homepage still reaches 422px at 390px with doubled text; shared recovery lacks a root/parent home/retry path; optional header/footer targets and age-gate policy assent need Central decisions. Reviewed legal working documents and retained existing support links without claiming mailbox verification. `FINISH-PUBLIC-SHARED-PROPOSALS.md` names exact files, content requests, owners and acceptance criteria. No unapproved legal copy or shared layout/global/schema edits.
5. **Verification and handover completed.** Final `node scripts/cloud-verify.mjs`: Site identity, types, lint, production build, **423/423 tests passed**. Focused evidence saved with hashes, before observations and environment limitations. This document is the closeout, not another automatic checkpoint loop.

## Changed files and evidence

Application changes: `app/home-media-player.tsx`, new `app/home-media-player.css`, CSS import in `app/shooting-sports/page.tsx`, new `app/shooting-sports/shooting-sports.css`. Form, media API, schema, bindings, lockfile, shared layout/styles, legal text and production assets are unchanged.

Acceptance tools: five `scripts/acceptance/finish-public-*.mjs` scripts (enquiry, journeys, player, presentation, recovery), plus browser scratch/launch adjustment in `scripts/acceptance/support/public-framework.mjs`. Documentation: closeout, shared proposals, this handover and `docs/testing/evidence/FINISH-PUBLIC-*` reports/screenshots/verifier log.

| Fresh evidence | Outcome | Meaning |
| --- | --- | --- |
| `FINISH-PUBLIC-enquiry.json` | 36 checks pass | Actual local form, intercepted POSTs |
| `FINISH-PUBLIC-journeys.json` | 12 checks pass | Combined navigation at two widths |
| `FINISH-PUBLIC-player.json` | 24 checks pass | Caption modes, MP4, fullscreen/loading/error/focus |
| `FINISH-PUBLIC-presentation.json` | 6 observations/checks pass | Measurement collection and targeted assertions; homepage enlarged overflow explicitly recorded, not passed as accessible |
| `FINISH-PUBLIC-recovery.json` | 2 fault observations recorded | Both 500 with no owned recovery/home link; recording success is **not** recovery acceptance |
| `FINISH-PUBLIC-cloud-verify.log` | All stages pass; 423 tests | Final application source, no deployment |

Before reports preserve missing caption-control failure and sports overflow. The initial presentation report's five checks passed because it recorded enlarged overflow as a finding; it did not assert absence of that defect. Two early browser `Page crashed` attempts preceded product assertions. Passing runs used disk-backed project scratch and `--disable-dev-shm-usage`; exact environmental cause is unproved. An initial journey assertion incorrectly expected different disclosure wording; the test was corrected to the actual supplied wording, not the application copy.

`FINISH-PUBLIC-validation.json` hashes the final tested files. Browser `sourceCommit` fields show v81 because application edits were uncommitted during execution; the hashes and `cb61198` bind final results to those edits. Before reports intentionally concern earlier source. Screenshots were visually reviewed: enlarged caption focus remains visible, sports list numbers remain intact and text wraps. The long element screenshot includes the sticky header at capture scroll position; it is not a whole-page stitched accessibility audit.

Local environment: Linux Node 22.22.1, installed Playwright/headless Chromium, real Vinext HTTP/RSC development routing on localhost:5193, empty Cloudflare environment and synthetic catalogue/media API responses. External browser requests blocked. No hosted DB, provider secret or production binding. Repeat from repository root with `TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/finish-public-<name>.mjs /tmp/report.json`; run these scripts sequentially because they share the port. Run `node scripts/cloud-verify.mjs` for complete non-deploying validation.

## Bounded performance and geometry

Six pages, two widths (1440/390), one route warm-up and two measured navigations each, existing age decision acknowledged. Browser routing disables cache; no CPU/network throttling. Resource counts, transfer bytes, DOMContentLoaded, TTFB, LCP and observed layout-shift sums are saved per sample. The final local verifier ran concurrently: timings are diagnostic dev samples, not a production benchmark or performance improvement claim. Chrome DevTools MCP required by the web-perf skill was unavailable; no Lighthouse score or trace is claimed.

| Route | Desktop TTFB / LCP ms, range | Mobile TTFB / LCP ms, range | Mobile width after doubled text |
| --- | --- | --- | --- |
| `/` | 19 / 156–164 | 17–19 / 88–104 | 422 (Central defect) |
| `/manufacturers` | 20–31 / 184–208 | 17–18 / 116–136 | 390 |
| `/manufacturers/hardy-rifles` | 26–43 / 124–160 | 51–70 / 168–212 | 390 |
| `/watch` | 14–21 / 176–184 | 16–26 / 156–216 | 390 |
| `/creators` | 13–14 / 128–148 | 14–25 / 92–112 | 390 |
| `/shooting-sports` | 13–23 / 124–132 | 13–16 / 56–76 | 390 |

Homepage layout-shift sums were 0.657–0.843 desktop and 0.716 mobile; others ranged 0–0.099. These are summed observer entries in this short dev window (not session-window production CLS). This is an unresolved shared presentation signal: Central should isolate built-worker styling/hydration and space reservation, then measure the released candidate in a bounded run. No causal diagnosis or performance sign-off follows from local development timings. The demonstrable owned regression here was enlarged-text sports geometry and it is fixed.

## Credited earlier acceptance

CP6-P has 16 isolated full-framework page/metadata failure/retry checks. Q–U record 78 checks covering Watch, directory, Hardy, unknown/ineligible/catalogue-failure routes and metadata. CP6-V has 38 repeated full-framework player-focus checks. Source-hash comparison is saved: P unchanged; R/S/T/V differ only in harness scratch/launch setup; Q additionally differs in the caption-fixed player; U additionally differs in the sports CSS import. Fresh focused checks cover those application edits; existing direct/empty/unavailable/metadata behavior remains credited with its original environment limits. No claim that prior tests were rerun or that all current routes passed on a hosted Worker.

CP6-I's first focus failure and passing repeat remain intact. CP6-V observed 9/12 immediate misses after modal removal, with 12/12 correct trigger returns within 1,500ms. Scheduled focus restoration is consistent with that observation but does not establish the cause of CP6-I's original failure.

## Remaining owner actions and acceptance

**Local:** implemented changes and bounded journeys pass. Open shared defects/capabilities and exact legal/contract inputs are listed in `FINISH-PUBLIC-SHARED-PROPOSALS.md`: root/parent recovery, optional nav targets, homepage text/shift review, library caption metadata, age-gate assent, approved terms/privacy/community/help/reporting copy. Central and the legal/content owner must explicitly resolve or restrict the tester scope. Studios must confirm delivery/receipt separately; intercepted form success is not persistence or mailbox evidence.

**Hosted:** Central's v81 release/backup handoff records 11 anonymous hosted checks. They concern v81, not this unintegrated source. After Central integrates and validates, record release/source/version and smoke `/`, `/watch`, `/manufacturers`, `/manufacturers/hardy-rifles`, `/creators`, `/shooting-sports`; follow the same gateway/return paths; confirm review noindex, disclosures, assets, existing support hrefs and no broken optional navigation. Exercise empty/error/root recovery only in a disposable environment. Any enquiry receipt test must be separately authorized and coordinated with Studios; do not send a real message merely to mark this list complete.

**Real provider / physical devices:** use an owner-approved already-published Stream film and normal tester account/access; never publish a fixture. Record device/OS/browser/version, film ID, hosted version, exact action/result and evidence:

1. Desktop physical keyboard: open the film from its library card, Tab/Shift+Tab through named controls, pause/play/mute/seek, enter and exit fullscreen, then Escape, Close and Back to films separately. Each exit must stop media, restore scroll and return visible focus to the original trigger. Repeat once after recoverable playback failure in a safe test environment.
2. Safari macOS and iPhone/iPad Safari: user-gesture playback, rotate portrait/landscape, native fullscreen entry/exit, background/foreground resume, controls and captions. Verify English track wording/accuracy against actual approved content; test hide/show when a real track exists, report unavailable honestly when absent. Real provider playback is separate from the repository MP4 result.
3. Physical small-screen and text settings: use actual browser 200% text/zoom and OS larger text, verify readable headings, labels, consent, pending/error/status, player controls and keyboard focus without clipped actionable text or horizontal overflow. Test screen-reader announcements for enquiry errors/status without sending production enquiries.
4. TV/browser/remote: record supported device, use only directional/select/back remote input; reach all playback controls and return to library without a pointer, trapped focus or continuing audio. If unsupported, owner must explicitly scope that platform out rather than accepting desktop emulation.

These steps remain unexecuted here. No physical-device, provider, policy approval or hosted acceptance is inferred from local test counts.
