# AA7 — Academy layout editor component acceptance

Clean baseline `12b3ad5`. Existing Site checked active/version 78 before work. No deployment or integration of that release into this branch. Academy & Accounts scope; no application defect requiring a fix was demonstrated.

## Existing evidence and added coverage

`tests/academy-layout-templates.test.mjs` already checks the banner service with isolated migrated SQLite, private/public/paused behavior, required publication approval, stale-write conflicts, unsafe destinations and owner denial before storage access. AA7 adds browser evidence for the owned `/studio/academy-layout` editor; it does not replace those service/API checks.

`scripts/acceptance/academy-aa7.mjs` bundles the actual page component with its owned CSS. Every request is intercepted; external requests are aborted. Synthetic existing banners use the repository's existing logo solely as a fixture preview. No artwork is generated, uploaded or imported. A successful draft save updates an in-memory record returned on reload. The only active-status POST is deliberately unconfirmed and receives a synthetic 400; no publication succeeds or reaches the real API.

`evidence/AA7/components.json` records **22 passing observations**, 11 each at 390 × 900 and 1440 × 900 CSS pixels:

- 401/403 owner-access denials show sign-in guidance and no save form.
- Empty editor defaults to draft, requires artwork and leaves publication consent unchecked. All seven destinations are selectable.
- Switching between populated slots loads the selected headline and rights owner; status defaults to draft and publication approval is reset.
- Existing-artwork edits require renewed rights confirmation before a request is sent.
- 503/409/403 saves retain every non-file form field, rights consent, selected asset and expected version. An unchanged retry sends the same payload. The API has no idempotency-key contract here; this is payload retention, not idempotent-write acceptance.
- The synthetic rejected unconfirmed publication retains input. Actual publication validation is covered separately by the existing service test.
- A successful private-draft fixture reloads the updated headline/version and clears consent for the next edit.

Zero uncaught page errors or checked horizontal page overflow. Screenshots capture rejected-save and saved-draft states at both widths; the mobile rejected-save screenshot was visually inspected. Form submits use keyboard focus/Enter in the error cases; full keyboard/assistive-technology acceptance is not claimed.

Run `node scripts/acceptance/academy-aa7.mjs` with Playwright/Chromium installed, or set `TNGO_PLAYWRIGHT_MODULE` to its module path. Optional `TNGO_EVIDENCE_DIR` overrides `/tmp/tngo-academy-aa7`. Chromium required process-sandbox escalation; dependencies and lockfile remain unchanged.

## Limits and validation

This is isolated component evidence, not hosted owner authorization, real upload handling, production banner delivery or successful database persistence. Existing active rows open with draft selected: saving that form chooses private draft, as stated in the editor. AA7 checks that existing behavior without changing publication policy. Unsaved edits are discarded on a deliberate slot switch; no cross-slot draft storage is introduced. A stale-version conflict requires obtaining fresh state before a valid save.

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 48 test files (68 existing lint warnings, zero errors). Full verifier outcomes and source hashes are recorded in `evidence/AA7/validation.json`. No application source, shared helper/API, migration, hosting setting, dependency or other owner's checkout changed. Central Command retains integration/publication responsibility. Preserve private imports, test-only Stripe, account records and verified backups.
