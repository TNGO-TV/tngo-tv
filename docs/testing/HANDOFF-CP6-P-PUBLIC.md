# CP6-P-PUBLIC — H06 full-framework error/retry acceptance

Started clean at `2b95552` on `codex/tngo-public-experience`. Central has integrated through CP6-O at `7f68827`; the owner reports it released. Fresh read-only Sites metadata reports active/latest version 79, without independently mapping that deployment to source. This handoff belongs to its local checkpoint commit. No deployment, production-content changes, provider calls or messages.

## Completed

H06 now has **local full-framework** acceptance beyond CP6-N's directly rendered fallback components. New `scripts/acceptance/brand-framework-recovery.mjs` runs the installed Vinext HTTP/RSC development server against the actual application routes, root/manufacturer layouts, metadata generation, client hydration and owned error boundary.

The test server injects separate page-render and generateMetadata failures for `/manufacturers/archon-firearms?source=h06#official-films`. Both reach “Brand page could not load” with public recovery links, hide the diagnostic from visible body text, and retain usable retry when the failure persists. Clearing the test fault then activating Retry page by keyboard makes a fresh document request, preserves path/query/fragment and recovers the Archon page and title. All 16 checks pass at 1440px and 390px; no browser page errors were observed.

Both error cases streamed HTTP **200**, then recovered to HTTP 200. This is recorded behavior, not a claimed HTTP 500 or hosted status acceptance. No application defect was reproduced and no product-source change was needed.

## Isolation and evidence

Faults exist only in a test-server Vite transform, selected by a local request header. A fixture supplies eligible catalogue data, Cloudflare env is empty, API responses are stubbed and external browser requests blocked. The real page/layout/error components remain in the framework render tree. No fault route/header logic was added to the application. Relevant public source and lockfile hashes match Central's integration commit.

An initial nonstandard dependency cache under `.sites-runtime` caused duplicate-default-export transform errors before route execution. Moving only this harness cache under ignored `node_modules/.vite-h06` resolved it. No packages or lockfile changed.

Evidence: `evidence/CP6-P-PUBLIC-framework.json` (all 16 results) and `evidence/CP6-P-PUBLIC-validation.json` (provenance, source comparison, hashes and limits). New harness ESLint and diff whitespace check pass. Existing CP6-N full 288-test result is retained as historical public-source evidence; no redundant full verifier ran because application code is unchanged.

Reproduce with an installed Playwright module selected by `TNGO_PLAYWRIGHT_MODULE`, then `node scripts/acceptance/brand-framework-recovery.mjs /tmp/CP6-P-framework.json`. It uses loopback port 5194, an ignored runtime directory and separate dependency cache; browser/server close at completion. It does not use the production Vite/Cloudflare configuration or load production bindings.

## Remaining boundaries / next action

H06's local page/metadata failure → persistent retry → recovery flow passes. Production Worker-adapter behavior, hosted fault injection and parent/root-layout failures remain untested here; the manufacturer error boundary does not promise to cover parent/root failures. Visible diagnostic checks are not production transport-payload sanitization acceptance. Physical-device, real-provider and other interactive acceptance checks remain open, including CP6-I player focus, optional shared navigation, captions and actual enquiry delivery.

Central can integrate this test/evidence-only commit after CP6-O and decides whether a production-shaped isolated Worker test is needed before hosted H06 acceptance. Do not break production services or content to exercise failure. Continue only with a separately bounded acceptance assignment; do not deploy.

Changed files: new acceptance harness, checkpoint register, owned route CSV, two evidence JSON files and this handoff. No application/API/schema/global layout/auth/hosting/dependency/migration changes.
