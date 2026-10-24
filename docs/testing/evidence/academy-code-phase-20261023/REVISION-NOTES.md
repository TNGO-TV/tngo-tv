# PR 36 correction evidence

Work continues on `codex/academy`; PR 36 remains draft. PR 28 and its ancestor implementation are preserved. Command's findings are recorded at https://github.com/zenascapetown-code/tngo-tv/pull/36#issuecomment-6376189702.

## ACAD-01

Lossless WOFF2 files were generated from the existing bundled Plus Jakarta Sans variable TTFs. Cmap, horizontal metrics, variable axes, names, OS/2 and horizontal header tables compare identically after decoding; glyph order is identical. Original TTFs and license are retained. Regular: 176,288 → 60,668 bytes. Italic: 183,188 → 66,068 bytes. Academy preloads the regular face, removing its late CSS discovery dependency. There are no new font families, weights, colours or sizes and no broad CSS/build rewrite.

Coordination delivery: the GitHub comment attempt returned `isError: true`; no detailed reason was retained in its local receipt. Read-back showed only Command's original comment, so the coordination note was not observed as delivered. It was not retried. The shared change is limited to the two font URLs in `app/globals.css`; Homepage/Command can review this concrete change in the existing PR. Direct cloud-thread notification is unavailable in this environment.

## ACAD-02 / ACAD-03

The remote read/modify/write assessment implementation is removed. The website sends one versioned native transaction with a stable idempotency key; absence of the native operation fails closed. Full quiz type and policy controls use that same contract. The proposed native module source and exact fields/methods are documented in `integrations/odoo/addons/tngo_academy_assessment/README.md`. No native extension or field was installed. Hosting support, approval and provider acceptance remain genuine dependencies, distinct from source/UI implementation.

Forced-interleaving tests execute the actual transaction coordinator: pass then fail, fail then pass, concurrent same-key retry, changed-key payload conflict, atomic rollback after karma/progress, attempt exhaustion and sixteen concurrent failed retakes. They demonstrate monotonic completion and exact attempt counts in the test store. Native Odoo/PostgreSQL acceptance is still required; SQLite results are not represented as that acceptance.

## ACAD-04 — unresolved design evidence

The latest explicit user instruction is to preserve Studio masters `138:4347` and `157:11747` onward. The follow-up explicitly requires reconciling master-specific guidance before restyling. Local saved design captures are historical frames; none contains these current Studio masters. The quota-held manifest has only the five earlier inspected current frames, and supplies no authoritative Studio Outline/Quiz/Pricing colour data. New Figma calls remain forbidden by the quota hold.

Therefore Studio is **not blindly restyled**. Its current dark rendering is an unresolved master/theme acceptance finding; the earlier PR claim that every Studio view already used light tokens was incorrect. That claim must not be repeated. The player remains dark per BUILD-PLAN. Current master theme confirmation remains blocked by the preserved Figma quota, not by a request for new design permission.

## Evidence revision boundaries

The original `verification.json`, reports and `components/` captures describe the pre-review source and are retained as historical evidence. Current correction evidence lives under `revision-components/`, `revision-lighthouse/` and the revision manifests. The first corrected Lighthouse run scored 91/91/92/94/92/95, using the same empty-catalogue protocol. Final-source measurements are recorded separately if the final build changes. No lower result is silently discarded.

A read-only `gh pr view 36` attempt returned `Post "https://api.github.com/graphql": Forbidden`. It was not retried or routed around. Existing recorded PR metadata/body are retained for the authorized update; this CLI error does not constitute a successful read or update.

## Local validation completed before publication

- `node scripts/cloud-verify.mjs` on Node 22.23.4: site identity, type-check, lint, build and full suite passed; 3,854 tests, 3,831 passed, 23 skipped, zero failed. The later final legend-spacing CSS and native constraint/source refinements are additionally covered by the final package build/test and syntax/focused checks; the native module remains uninstalled.
- `npm run lint`: zero errors, 120 warnings (including the new native quiz image warning); no rules suppressed.
- `revision-components/component-browser.json`: 108 captures, 36 component/state variants at 390/1440/1920, zero document overflow or browser errors. Six quiz types submit; unknown-response retry keeps identical key/body and frozen answers; confirmed retry uses a new key; tap-image keyboard coordinates and checkpoint gating are exercised. All captures were locally inspected, and focus-outline/legend overlap was corrected and recaptured.
- Native coordinator regression tests execute nine concurrent/rollback/grading cases. Adapter Python syntax parses. These are source/local-store checks, not evidence of a working installed Odoo module.

The final package test, final-source public captures and performance results are recorded in `revision-verification.json`. Historical reports remain in place; the active PR table links only the current evidence generation.

## Final-source results

`npm test` rebuilt the final source and passed 3,854 tests: 3,831 passed, 23 skipped, zero failed. Final public captures: 18/18 HTTP 200, no overflow/browser errors, 20px phone gutters. Final Lighthouse scores in route order (home, Firearms 101, Skills and Training, Gunsmith, Sport Shooting, Advanced Skills): **91, 93, 92, 91, 90, 93**; all meet 90. Accessibility is 100 and best practices 92 on all six. The complete reports are in `revision-lighthouse-final/`. This second corrected-source run followed the final quiz CSS/build changes, uses the same protocol, and replaces no historical report. Populated/provider acceptance remains blocked.
