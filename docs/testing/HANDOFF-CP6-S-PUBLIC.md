# CP6-S-PUBLIC — Full-framework Hardy navigation and retry

Started clean at `97025cb` on `codex/tngo-public-experience`. Checkpoint 3 of five explicitly authorized in this task. This handoff belongs to its local commit. No deployment, production changes or provider actions.

## Completed

Exercised Hardy through full HTTP/RSC rendering and hydration at 1440/390px. A failing library keeps valid hero/contact links; client Retry library restores fixture films and collections; keyboard collection jumps reach rendered sections; section/search filters keep only valid visible collection links; Clear filters restores the entire journey; a malformed incoming fragment leaves the library usable. The actual contact form and shared layout remained in the tree.

All 14 full-framework checks passed, with no browser page errors. No application defect required a source change. The initial harness used an ambiguous generic select locator once; the full page also contains the enquiry-type select. It was corrected to the library's Section control and the complete run passed.

## Evidence and boundaries

`evidence/CP6-S-PUBLIC-framework.json` contains observed results; `evidence/CP6-S-PUBLIC-validation.json` records hashes and provenance. Run `TNGO_PLAYWRIGHT_MODULE=/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs node scripts/acceptance/hardy-framework.mjs /tmp/CP6-S-PUBLIC.json` in this environment, or select an installed Playwright module elsewhere. The shared `scripts/acceptance/support/public-framework.mjs` runs actual routes/layouts through local Vinext HTTP/RSC with fixture catalogue/media, empty Cloudflare env, stubbed API responses and external browser requests blocked. Its server and browser close after the run.

New/changed harness ESLint and diff checks passed. Application source/lockfile are unchanged, so the full application verifier was not rerun. This evidence does not establish deployed Cloudflare Worker, real-provider, physical-device or production-content acceptance. No film was played or enquiry sent. Media data is fixture-only; real Stream, captions, device playback and hosted request acceptance remain open.

Changed files: acceptance harness/support as applicable, this handoff, two evidence reports, owned route CSV and checkpoint register. No application/API/schema/auth/global layout/hosting/dependency/migration changes. Central retains integration and release. Initial task metadata reported active/latest Site version 79; it does not independently identify deployed source.

## Next checkpoint

Continue CP6-T: full-framework unknown/ineligible brand not-found versus catalogue outage, response/noindex observations and interactive public recovery. Save a separate commit/handoff, then complete the fifth checkpoint.
