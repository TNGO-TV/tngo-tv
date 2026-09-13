# AA5 — Pricing & sales component acceptance

Baseline clean `619066b`. Existing Site checked active/version 77 before work. Academy & Accounts scope; no application defect requiring a change was demonstrated. This is an acceptance-evidence checkpoint only, with no deployment, production writes, commercial-policy changes or provider activation.

## Evidence

`scripts/acceptance/academy-aa5.mjs` bundles the current CourseStudio, CoursePricingPanel and CoursePaywallControl with owned CSS. Framework navigation is stubbed; every browser request is intercepted and external requests aborted. Session records and PATCH responses are synthetic. Successful writes update an in-memory record returned by the next session request; they do not test database persistence or authorization enforcement.

`evidence/AA5/components.json` records **38 passing observations**, 19 each at 390 × 900 and 1440 × 900 CSS pixels, with zero uncaught page errors and no observed horizontal page overflow:

- Draft paid owner/admin/editor/viewer states: editing permitted for the first three; paywall changes available only to the owner.
- In-review, approved, published and archived prices locked; owner paywall control remains available except for archived records.
- Free draft with provider configuration disabled, no price input and no paywall activation control.
- 503 and 409 pricing responses retain paid selection and `49.95`, preserve the expected version and send exactly 4,995 cents; Save remains usable. Keyboard Enter activates the first save.
- Zero, excess precision, negative and nonnumeric prices produce no mutation.
- Successful synthetic price save reloads the updated session; paid-to-free sends zero cents. No checkout activation request is made.
- Matching and mismatched saved test-checkout records display their respective status. The session's provider flags remain disabled in every case. The matching-record message does not establish provider availability or actual checkout operation.
- Failed/conflicting paywall changes preserve the saved state and permit retry; successful off/on changes preserve the saved price in the fixture.

Screenshots capture conflict and paid states at both widths. The mobile conflict screenshot was visually inspected. The checkout/paywall panels describe the saved record while the form can contain unsaved edits; the conflict screenshot deliberately shows that distinction.

Run `node scripts/acceptance/academy-aa5.mjs` with Playwright and Chromium installed, or select an external Playwright module with `TNGO_PLAYWRIGHT_MODULE`. Optional `TNGO_EVIDENCE_DIR` overrides `/tmp/tngo-academy-aa5`. Chromium required process-sandbox escalation here. No dependency or lockfile changes were needed.

## Verification and limits

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 48 test files (71 lint warnings, zero errors). Removing three unused fixture records returned the final standalone `npm run lint` to 68 existing warnings, zero errors; the final browser harness was rerun successfully. Full verifier results and source hashes are recorded in `evidence/AA5/validation.json`. Existing `tests/academy-pricing.integration.test.mjs` and `tests/academy-paywall.integration.test.mjs` exercise handler/database behavior separately; the new browser fixture does not replace them or claim complete API coverage.

No shared helper, API contract, migration, hosting configuration or other owner's checkout changed. All money remains test-only. Active-provider checkout, signed-in hosted role enforcement, real payments/media, human UAT and comprehensive accessibility checks remain separate acceptance gates. A stale-version conflict retains edits but still requires obtaining the latest course state before another valid save; automatic conflict merging is not tested or introduced.
