# AA6 — Review and readiness component acceptance

Clean baseline `37b5c5e`. The existing Site was active at **version 78** when checked before work, up from the AA5 observation of 77. This task did not deploy or integrate that release into the local branch. Central Command owns release integration. No application defect requiring a fix was demonstrated in this bounded checkpoint.

## Evidence and coverage

`scripts/acceptance/academy-aa6.mjs` bundles the current CourseStudio/Review component and owned CSS. Every browser request is intercepted; external traffic is aborted. Synthetic sessions model course states and roles. Every invoked submit/review POST receives a simulated error; no successful publication, commerce activation or production write is attempted.

`evidence/AA6/components.json` records **50 passing observations**, 25 each at 390 × 900 and 1440 × 900 CSS pixels:

- Empty selection and six incomplete-draft cases: missing instructor, insufficient description, no outcomes, empty curriculum, unready lesson and missing paid price.
- Ready owner/admin/editor/viewer drafts: only owner and admin have submission controls. None exposes approval from draft.
- Rights confirmation is required by browser validation; an unchecked form sends no request.
- Submission 503/409/403 responses retain the checked confirmation, keep submission usable and reuse the same expected version, body and idempotency key for identical retries.
- Pending-review admin/editor/viewer sessions have neither approval nor request-changes controls and cannot resubmit.
- Owner approval and request-changes 503/409/403 responses leave the course locked in pending review, preserve retry identity and do not reveal publication controls.
- Paid approved course with disabled providers stays held, with checkout activation disabled and no publication button. Free approved owner sees the explicit publication button, which is not invoked. Approved non-owner sees the owner-publication requirement. Published fixtures expose no repeated submit/publish action.

Zero uncaught component page errors or checked horizontal page overflow. Submit and review error screenshots are saved at both widths; mobile pending-review rendering was visually inspected. Files named `review-conflict-*` capture the final 403 denial after the 409 cases, not a screenshot of the conflict itself; JSON records all three response classes.

Run `node scripts/acceptance/academy-aa6.mjs` with Playwright/Chromium installed, or set `TNGO_PLAYWRIGHT_MODULE` to its module path. Optional `TNGO_EVIDENCE_DIR` overrides `/tmp/tngo-academy-aa6`. No new dependency or lockfile changes; Chromium required process-sandbox escalation in this environment.

## Limits and verification

This is component acceptance for `/course-studio`, not hosted route authorization, database snapshot integrity, successful review lifecycle or real-provider acceptance. Existing Academy lifecycle/authoring handler tests remain separate evidence. The harness uses focus/Enter for rejected actions but is not a comprehensive keyboard or assistive-technology audit. API conflicts require fresh state; retries of an unchanged stale version are expected to remain rejected by the real backend.

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 48 test files, with 68 existing lint warnings and zero errors. Full verifier outcomes and source hashes are recorded in `evidence/AA6/validation.json`. No application code, shared contract/helper, migration, hosting setting, dependency or other owner's checkout changed. Private imports, test-only Stripe, publication approval and verified backups remain intact.
