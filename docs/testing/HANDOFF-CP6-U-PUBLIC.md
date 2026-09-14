# CP6-U-PUBLIC — Full-framework public metadata responses

Started clean at `2e2e571` on `codex/tngo-public-experience`. Checkpoint 5 of five explicitly authorized in this task. This handoff belongs to its local commit. No deployment, production changes or provider actions.

## Completed

Parsed actual server HTML from eight public URL cases, including a selected/tracked Watch URL, using DOMParser rather than inspecting metadata exports. Verified exactly one intended absolute canonical, correct title/description, HTML noindex/nofollow, and HTTP 200. Requested actual sitemap/robots routes: XML contained unique canonical public destinations and the read-only course-list fixture, private workflows were excluded, robots kept its canonical sitemap/exclusions, and a catalogue outage returned HTTP 500 without fabricated discovery XML.

All 20 full-framework checks passed, with no browser page errors. No application defect required a source change. All 20 checks pass. The shared harness gained an optional source-transform callback used only by this scenario to substitute the sitemap's read-only course-list dependency; prior scenarios' default fixture behavior is unchanged. No Academy file was edited and backend eligibility gates were not reaccepted from a fixture.

## Evidence and boundaries

`evidence/CP6-U-PUBLIC-framework.json` contains observed results; `evidence/CP6-U-PUBLIC-validation.json` records hashes and provenance. Run `TNGO_PLAYWRIGHT_MODULE=/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs node scripts/acceptance/metadata-framework.mjs /tmp/CP6-U-PUBLIC.json` in this environment, or select an installed Playwright module elsewhere. The shared `scripts/acceptance/support/public-framework.mjs` runs actual routes/layouts through local Vinext HTTP/RSC with fixture catalogue/media, empty Cloudflare env, stubbed API responses and external browser requests blocked. Its server and browser close after the run.

New/changed harness ESLint and diff checks passed. Application source/lockfile are unchanged, so the full application verifier was not rerun. This evidence does not establish deployed Cloudflare Worker, real-provider, physical-device or production-content acceptance. The dev server does not execute the production Worker adapter: x-robots-tag was absent and recorded as null. HTML review noindex is verified here; hosted Worker headers, SEO crawl behavior, published eligibility and production response semantics remain Central checks.

Changed files: acceptance harness/support as applicable, this handoff, two evidence reports, owned route CSV and checkpoint register. No application/API/schema/auth/global layout/hosting/dependency/migration changes. Central retains integration and release. Initial task metadata reported active/latest Site version 79; it does not independently identify deployed source.

## Next checkpoint

All five requested checkpoints Q–U are complete. Central should integrate the five test/evidence commits in order, with predecessor CP6-P (48e57af) if not yet integrated, and retain production-shaped/hosted, physical-device, real-provider and remaining interactive acceptance gates. No further checkpoint or deployment is started in this task.

## Five-checkpoint integration summary

| Checkpoint | Commit | Passing full-framework checks |
| --- | --- | --- |
| Q — Watch recovery | `4853733` | 12 |
| R — Directory recovery | `97025cb` | 14 |
| S — Hardy navigation/retry | `d5d17e9` | 14 |
| T — Unknown/ineligible brand recovery | `2e2e571` | 18 |
| U — HTTP metadata responses | This handoff's commit | 20 |

Total: **78 passing checks, zero browser page errors**, each recorded against its checkpoint source. Application/server/schema/worker/hosting/dependency paths remain unchanged from `48e57af`. ESLint passed for each new harness. No application unit-suite rerun or new production validation is claimed. Central's combined candidate and release authority are unchanged; prior handoffs remain historical rather than being relabelled as live acceptance.
