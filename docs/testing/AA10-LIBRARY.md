# AA10 — Learner library UI

Baseline `9ac0d1b`, clean tree; Site metadata active/latest version 78. First of three checkpoints explicitly authorized in this task. No application fix or deployment.

The actual async library page and `LearnerCourseGrid` run in an esbuild browser fixture with substituted `requireCustomerUser` and `getLearnerAcademyLibrary`. Identity is supplied, not authenticated. This checks page composition and service arguments, not SQL isolation or hosted account acceptance. All network requests are intercepted. The existing logo is used only as a fixture preview.

**21 passing observations**, seven each at 390×900, 1440×900 and 720×450 CSS pixels: empty/discovery links; service-error state without cards; exact supplied account ID/email passed to the service; populated cards and count; encoded start/continue links and 0–100 progress clamping; keyboard Tab between course links; fresh account render replacing prior cards/name and singular count; identity denial preventing a library call. Some observations group related assertions. No uncaught errors or horizontal overflow observed. 720×450 models reflow, not native zoom or physical-device acceptance.

The first screenshot inspection found a fixture omission: missing global paper background tokens. The harness was corrected to include repository global and Academy CSS; all 21 observations passed again. Final mobile screenshot was inspected. This was not an application defect. Styles are bundled directly by esbuild, not through the production Tailwind pipeline; no utility-class or complete app-shell fidelity is claimed.

Full cloud verifier passed identity, typecheck, lint, production build and all **48 test files**, with 68 existing warnings/zero errors. After the fixture stylesheet adjustment, its focused lint and final browser run passed. No application source changed. Evidence: `evidence/AA10/components.json`, screenshots and `validation.json`. Harness: `scripts/acceptance/academy-aa10.mjs`; set `TNGO_PLAYWRIGHT_MODULE` if Playwright is externally installed and optionally `TNGO_EVIDENCE_DIR`. Chromium required process-sandbox escalation.

Hosted library authorization, actual database progress and human/device acceptance remain open. No shared helper, migration, contract, dependency, hosting/provider or other-owner changes. Next checkpoint AA11: enrollment controls for free, test-paid, existing-access and unavailable states, with isolated failure/retry/navigation checks.
