# AA3 — Academy and account UI checks

Baseline: `f19d3ea`. Candidate-only work; live Site was active at version 77 before changes. No deployment.

## Scope and evidence

Chromium checked 390 × 900 and 1440 × 900 viewports. These are browser viewport checks, not physical-device acceptance.

- `evidence/AA3/pages.json`: 14 observations from the actual local Vite application, freshly migrated isolated SQLite and synthetic course/commerce fixtures. Academy discovery, published detail, upcoming announcement and account/sign-in shells returned 200 without horizontal overflow. The retired course-preview path returned 404. Discovery no-match search and reset worked at both widths. Clerk was disabled and external requests blocked. The supplied external return destination did not navigate away in this disabled shell; this does **not** validate an active provider callback or sign-in security.
- `evidence/AA3/components.json`: 16 passing observations from actual CourseStudio and LearnerCourseExperience components with owned CSS. Framework navigation and every API response were browser fixtures. Checked Studio empty, Marketing navigation/mobile-menu closure, denied Studio, denied learner/library destination, empty learner, article rendering, progress-label contrast and failed progress retry. Two simulated 503 saves preserved the same event ID and request body; retry stayed usable. No uncaught page errors or observed horizontal overflow.
- Course and learner screenshots are in `evidence/AA3/`. Generated bundles and local fixture state are excluded from Git. No production data, account session or media was used.

## AA3-F01 — fixed, P2

“Lesson progress” inherited pale text from the lesson panel while its own panel had a pale background. Browser-computed contrast was 1.015:1, making the label almost invisible. `app/academy/academy.css` now gives the progress controls explicit dark text. Measured contrast is 16.333:1 at both widths; after screenshots were visually checked. The completed panel retains its existing explicit white text.

`components-before.json` records the failing contrast assertion. `scripts/acceptance/academy-ui.mjs` provides the isolated browser regression and exits nonzero on failed assertions. Run with Playwright installed (or set `TNGO_PLAYWRIGHT_MODULE` to its module path), Chromium dependencies available, and optionally `TNGO_EVIDENCE_DIR` for output. Command: `node scripts/acceptance/academy-ui.mjs`. It bundles current components with esbuild and intercepts every browser request; no running app or production credentials are required.

## Verification and limits

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 48 test files. Lint: 68 existing warnings, zero errors.

This closes a bounded subset of AA-N06, not all UI acceptance. Populated authoring forms, successful progress persistence through the browser, keyboard/zoom coverage, active provider sign-in, real media playback and human hosted acceptance remain open. Existing handler evidence remains separate. No new backup prerequisite or change to verified recovery evidence.
