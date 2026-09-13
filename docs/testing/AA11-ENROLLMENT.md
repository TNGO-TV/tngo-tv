# AA11 — Enrollment action UI

Clean baseline `6201368`; second of three checkpoints explicitly authorized in this task. Site metadata observed active/latest version 78 at task entry. No application fix required; no deployment or provider transaction.

**40 passing observations**, 20 each at 390×900 and 1440×900, exercise the current `AcademyEnrollmentAction` with repository global/Academy CSS, synthetic POST responses and captured navigation:

- Existing access on free/paid/invitation courses exposes the encoded learner link without a mutation button.
- Anonymous free/test-paid entry preserves the supplied sign-in return link; inactive paid and invitation paths remain disabled.
- Free enrollment disables the pending button, retains a usable retry after 503, accepts keyboard Enter, and routes to learner/refresh after synthetic success. 401/403/409 errors do not navigate.
- Test-paid retries preserve the same idempotency key across 503/409; the client sends no price/body. Existing-access API response routes to the learner.
- Foreign, insecure, credential-bearing, JavaScript and missing checkout URLs show an error without navigating. Valid Stripe test and internal status destinations are captured and fulfilled by the fixture; no Stripe request reaches a provider.

No observed page errors or horizontal overflow. The mobile failed-checkout screenshot was visually inspected. This is component evidence, not checkout/session creation, server authorization, provider callback or real browser sign-in acceptance. Styles are bundled directly by esbuild; complete production app-shell/Tailwind fidelity and full accessibility are not claimed.

Harness: `scripts/acceptance/academy-aa11.mjs`, with optional `TNGO_PLAYWRIGHT_MODULE` and `TNGO_EVIDENCE_DIR`. Chromium required process-sandbox escalation. Browser JSON/screenshots and full verifier outcomes are under `evidence/AA11/`. No dependency, lockfile, shared contract, migration, hosting/provider or other-owner changes.

AA-N02 hosted free/test-paid course journeys and AA-N01 real account acceptance remain open. Next AA12 closes the separately identified successful Academy banner admin GET/POST handler gap. The admin endpoint consumes JSON referencing an existing asset; the historical matrix's multipart wording belongs to the separate asset upload path, not this endpoint.

Full cloud verifier passed Site identity, typecheck, lint, production build and all **48 test files** (68 existing lint warnings, zero errors).
