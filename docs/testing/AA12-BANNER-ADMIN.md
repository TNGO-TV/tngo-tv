# AA12 — Academy banner admin handler acceptance

Clean baseline `02f5ea0`; third and final checkpoint explicitly authorized in this task. Fresh Site metadata still reports active/latest version **78**. No deployment, production data write or publication.

## Demonstrated defects

**AA12-F01 / P2:** a database failure in admin GET escaped the handler instead of using the Academy JSON error response. The new fixture injects a read failure and requires a controlled 500 without internal error text. GET now routes database failures through the existing `academyStudioError` helper. Owner authorization still executes before database access.

**AA12-F02 / P2:** JSON `null` passed parsing, then dereferencing banner fields raised a generic 500. POST now requires a JSON object, rejecting null/scalars/arrays with `BANNER_INPUT_INVALID`/400. Existing field, rights, publication consent, asset and version validation is unchanged.

Both fixes are confined to `app/api/studio/academy-banners/route.ts`. No shared helper, migration or schema changed; response behavior for these failure cases is the only API integration notice.

## Actual handler evidence

`tests/academy-banner-admin.integration.test.mjs` runs the current GET/POST, bounded JSON reader, Academy error mapping, banner service and rate limiter with a fresh in-memory SQLite database, all repository SQL migrations and foreign keys enabled. The owner identity result is supplied; the fixture asserts POST requests `sameOrigin: true`, but does not claim real middleware/session/CSRF acceptance. No R2/provider request is made; a synthetic ready asset record supplies the existing-asset contract.

Seven cases passed:

1. Private JSON draft creation, actor attribution, update, GET reload and private/no-store headers; stale save returns 409 without replacing the current record.
2. Supplied owner denial precedes all database/rate-limit calls on GET and POST.
3. Null JSON receives a controlled 400 with no banner row.
4. Malformed and oversized actual request bodies receive 400/413 without banner writes.
5. Rights/publication consent, missing asset and unsafe destination validation block writes.
6. Twenty accepted actor requests; request 21 receives 429 without advancing the banner version.
7. Injected read/write database failures produce controlled generic errors; removal of the fault allows retry, and failed insert leaves no banner row.

The initial run passed five cases and failed the two regressions; `evidence/AA12/handler-cases.json` records before/after outcomes. A focused run of the new test file plus existing `academy-layout-templates.test.mjs` passed. Existing layout tests separately establish service publication/private/public/paused behavior. No new successful active-status action was used; all new successful saves remain private drafts.

The admin endpoint consumes **JSON referencing an existing asset**, not multipart upload. AA8's historical multipart acceptance wording was incorrect for this route and is corrected in the current matrix. Real asset upload/delivery and hosted owner authorization remain open and separately owned where reusable media mechanisms are involved.

## Validation and continuation

Full cloud verifier passed Site identity, typecheck, lint, production build and **49 test files** (68 existing warnings, zero errors). Outcomes and source hashes are in `evidence/AA12/validation.json`. Central Command must integrate the compatible source changes and validate the exact release. Existing Site/DB/BUCKET, private imports, test-only Stripe, account records and other owners' checkouts were preserved.

All three checkpoints requested in this task are now handed over separately: AA10 library UI, AA11 enrollment UI, AA12 banner admin handlers. Hosted account/inbox, authentic course media, Stripe test lifecycle, real device/accessibility and human acceptance remain unresolved; exact timecode resume and learner-device approval policy still require Central Command decisions.

Next bounded checkpoint **AA13 Academy course cover authoring UI**: inspect `app/course-studio/course-cover-panel.tsx` and its Course Studio integration and existing cover handler/service tests, then exercise selected-course artwork/rights, invalid file metadata, upload errors/conflicts and retained edits using isolated APIs and existing repository imagery. Keep actual upload/processing/R2/provider acceptance distinct. Fix demonstrated owned issues, save evidence/handoff and commit; do not deploy or publish fixture media.
