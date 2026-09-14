# CP6-R-PUBLIC — Full-framework brand-directory recovery

Started clean at `4853733` on `codex/tngo-public-experience`. Checkpoint 2 of five explicitly authorized in this task. This handoff belongs to its local commit. No deployment, production changes or provider actions.

## Completed

Exercised the directory through real HTTP/RSC routing at 1440/390px: outage has useful retry without misleading search; retry restores all four fixture-eligible channels; trimmed case-insensitive search finds Archon; no-match copy differs from an empty inventory; Clear search restores cards; an empty inventory removes unusable filters and its Return to Watch link navigates successfully.

All 14 full-framework checks passed, with no browser page errors. No application defect required a source change. 

## Evidence and boundaries

`evidence/CP6-R-PUBLIC-framework.json` contains observed results; `evidence/CP6-R-PUBLIC-validation.json` records hashes and provenance. Run `TNGO_PLAYWRIGHT_MODULE=/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs node scripts/acceptance/directory-framework.mjs /tmp/CP6-R-PUBLIC.json` in this environment, or select an installed Playwright module elsewhere. The shared `scripts/acceptance/support/public-framework.mjs` runs actual routes/layouts through local Vinext HTTP/RSC with fixture catalogue/media, empty Cloudflare env, stubbed API responses and external browser requests blocked. Its server and browser close after the run.

New/changed harness ESLint and diff checks passed. Application source/lockfile are unchanged, so the full application verifier was not rerun. This evidence does not establish deployed Cloudflare Worker, real-provider, physical-device or production-content acceptance. Existing interactive/provider/physical-device acceptance gaps remain open.

Changed files: acceptance harness/support as applicable, this handoff, two evidence reports, owned route CSV and checkpoint register. No application/API/schema/auth/global layout/hosting/dependency/migration changes. Central retains integration and release. Initial task metadata reported active/latest Site version 79; it does not independently identify deployed source.

## Next checkpoint

Continue CP6-S: full-framework Hardy deep links, visible collection filters and client-library failure/retry. Save its own commit/handoff before the remaining two checkpoints.
