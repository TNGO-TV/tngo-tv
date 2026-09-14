# AA4 — Populated authoring and learner progress

Academy & Accounts checkpoint on clean baseline `c7a282a`, existing branch `codex/backend-recovery-homepage`. Site metadata checked before edits: active, version 77, `https://tngotv.com`. No deployment or production/provider writes.

## Demonstrated defect: AA4-F01 / P1 — wrong course brief on selection

In Courses, edit Alpha's title, then select Beta. Before the fix, the heading and save destination changed to Beta but uncontrolled inputs retained Alpha's values. A subsequent save could overwrite Beta's brief with the wrong course content. The browser reproduced the stale title; the existing save handler derives its target from the selected course.

The editor form now has `key={selected.id}` so a different course initializes all fields from that record. The key does not change during a failed save, preserving the current input for retry. The regression asserts Beta's title/full description and that its captured PATCH carries Beta's title to Beta's URL. It checks failed-save retention both before and after switching. Unsaved edits are not preserved when deliberately switching courses; cross-course draft storage is outside this change.

`evidence/AA4/components-before.json` and `course-switch-before-390.png` record the failure. The before harness blocked the logo request; final screenshots serve the existing repository logo. This fixture-only asset difference is unrelated to the defect.

## Acceptance evidence and route coverage

`evidence/AA4/components.json` contains **45 passing observations**, 15 at each viewport: 390 × 900, 1440 × 900 and 720 × 450 CSS pixels. The last models the available layout space of a 1440 × 900 desktop at 200% browser zoom; native browser zoom and physical devices were not exercised.

- `/course-studio` component: populated course selection/brief, new private course, module, article lesson and private marketing opportunity forms. Simulated 503 saves retain every FormData field, keep retry usable and reuse the same idempotency key/body. A new lesson retains its default preview-disabled value. No horizontal page overflow in the checked editor, curriculum or marketing states.
- `/academy/learn/[courseId]` component: keyboard range adjustment and Tab to Save, partial progress to 20%, summary to 10% across two lessons, completion of both lessons and enrollment summary to 100%, reload from the updated in-memory fixture, expected-version advancement and distinct event IDs for distinct successful writes.
- Navigation and submits use focus plus Enter; the progress control uses ArrowRight and Tab. This is bounded keyboard interaction coverage, not a full tab-order, focus-restoration or screen-reader audit.
- Zero uncaught component page errors. Final mobile course-editor/curriculum and zoom-equivalent curriculum/learner screenshots were visually inspected. Screenshots are full-page captures, so their image heights exceed the viewport heights.

Harness: `scripts/acceptance/academy-aa4.mjs`, using current React components and owned CSS bundled with esbuild. Framework navigation is stubbed. All requests are intercepted; external requests are aborted. Every API is synthetic, and writes only affect captured requests or in-memory learner fixture state. This verifies UI behavior, not signed-in route authorization, actual database persistence, real media or provider callbacks. Existing AA2 handler evidence is complementary, not replaced. The two owned page entries in `AA1-route-coverage.csv` link this evidence; no backend route is marked accepted by these fixtures.

Run `node scripts/acceptance/academy-aa4.mjs` with Playwright/Chromium available, or set `TNGO_PLAYWRIGHT_MODULE` to its installed module path. Optional `TNGO_EVIDENCE_DIR` selects output; default is `/tmp/tngo-academy-aa4`. No new dependency or lockfile changes. Chromium required execution outside the process sandbox in this environment.

## Verification and boundaries

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all **48 test files**. Lint retains 68 warnings, zero errors. `evidence/AA4/validation.json` records the checks and source hashes. No migration, shared helper, API contract, hosting setting, provider activation or other owner's checkout changed. The sole application change is the owned course editor form key.

Central Command owns integration and release. Active-provider account acceptance, real protected media, hosted progress persistence, native zoom/assistive technology and human UAT remain open. Exact timecode resume and learner self-activation remain separate product/API decisions. Existing backups and account records were preserved.
