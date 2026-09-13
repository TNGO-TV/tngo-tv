# CP1 — accounts and testing environment

Observed 13 September 2026, approximately 13:24 SAST. Evidence: [sanitized snapshot](evidence/CP1-20260913.json). Tested source: `dcdebab96196194902bfda8924d7079661ee259a`; live Site remains version 74. No application code, production grants, provider configuration or content changed.

## Acceptance standard

The owner clarified that testing must operate as the live service and that they will use it continuously. Keep both internal and external testing in scope. This does not make fixture tests equivalent to live acceptance or authorize public Google consent, real Stripe charges, fixture publication or new infrastructure. No always-on monitor or service was installed by CP1.

**Readiness: local account authorization checks pass; full live account readiness is not yet established.** The outstanding items below must remain in the final CP6 gate. They do not block independent CP2 work.

## Current provider and live evidence

- Sites reports the existing TNGO Site active, version 74, public access at `https://tngotv.com`. Local hosting identity still binds `DB` and `BUCKET`.
- Clerk CLI 3.3.0 host health check passes authentication, application linkage and both existing instance IDs. The first sandbox check could not access host/network capabilities; the successful host rerun supersedes that result. Shell completion is the only host doctor warning.
- Production deployment reports complete DNS, SSL, mail and Google. Passwords are enabled and required, minimum 15 characters; email verification is required at signup. Email-code sign-in is enabled. Signup mode is public, with bot protection enabled. Sessions have a seven-day maximum lifetime, no inactivity timeout, and multi-session mode disabled. No settings were changed.
- Existing owner subject remains email-verified, password-enabled, neither banned nor locked. It has no connected Google external account. This proves account state, not a fresh login or current database owner-grant acceptance. The prior explicit owner binding and ticket session acceptance are recorded in `../clerk-production-connection.md`.
- Fresh anonymous Chromium visits to sign-in and signup returned 200 and rendered email, password and Google controls. `/account` returned an anonymous account shell, not private access. `/studio`, `/course-studio` and `/channel-studio` redirected to sign-in.
- `/api/account/access`, `/api/studio/account-inventory`, `/api/academy-studio/session` and `/api/brand-studio/session` each returned 401 with `Cache-Control: private, no-store`.
- Clicking Google reached `accounts.google.com/v3/signin/identifier`. No Google identity, consent or completed callback was tested. Restricted Google tester eligibility remains owner-managed; configured OAuth is not evidence of eligibility.
- Recovery inspection found no “Forgot password?” control on the initial combined email/password form. Its password input is optional. A guessed `#/forgot-password` URL returned the initial form. An initial locator attempt timed out; a second DOM inspection confirmed the missing initial control. No identifier was submitted, email dispatched or password reset. The account-specific next step is unverified; this is not yet proof that recovery is broken.

## Account paths and data scope

| Scenario | Live path and requirements | Isolated coverage / remaining acceptance |
| --- | --- | --- |
| Owner | `/sign-in` → `/account` → authorized Studio; use the existing verified owner account | Explicit subject binding, owner inventory and workspace access pass in migrated SQLite. Fresh normal production login and sign-out pending. |
| Internal instructor | Normal verified account plus an existing approved invitation/grant for the instructor channel; enter `/course-studio` | Instructor editor and non-owner boundary pass locally. Named live tester and scoped grant acceptance pending. |
| Brand editor/viewer | Normal verified account plus an approved channel invitation; enter `/channel-studio` | Exact account matching, viewer write denial, cross-channel denial and revoked grants covered locally. Current live role assignments not provisioned or verified. |
| External learner / non-purchaser | `/sign-up`, verify their own inbox, then `/account` and `/academy/library`; no workspace privilege follows signup | Unverified/banned/locked identities and missing grants denied locally. Actual external signup and inbox delivery pending. |
| Purchaser | Same verified learner identity; valid test purchase determines course entitlement, not a Studio role | Commerce fixture support exists in `tests/support/academy-commerce-fixture.mjs`; payment and content acceptance belong to CP3. No live purchased account or course fabricated. |
| Anonymous | Public discovery and account entry; no private API access | Four live API denials passed. |

Google is optional for an email/password tester but may only be advertised as tested after an approved Google test user completes consent and returns to TNGO. No designated external identities were supplied; the owner's clarification established the live-use standard rather than a tester roster. Do not request credentials in chat.

## Repeatable isolated checks

Run from the repository root with Node 22.13+ on Linux. This checkout already had dependencies; no fresh-checkout install was needed and `package-lock.json` is unchanged. On a fresh checkout run `npm run install:ci` once and wait for completion.

```sh
node --test tests/clerk-customer.integration.test.mjs tests/brand-access.test.mjs tests/clerk-browser-bundle.test.mjs
node scripts/cloud-verify.mjs
```

The focused run passed all three files; the full verifier passed Site identity, typecheck, lint, production build and all 43 test files. Lint reports 68 warnings and zero errors. Build warnings include deprecated `punycode` and large chunks. No application change was made, so no new warning attribution is claimed.

The role test creates `DatabaseSync(':memory:')`, applies the repository's migrations, seeds owner/viewer/brand/instructor identities, asserts scope and revocation, and closes the database. It uses fixture JWT signing keys with the real Clerk verifier and mocks provider profile lookup. It exercises valid/expired/bad-signature/wrong-issuer/wrong-party tokens, pending sessions, concurrent identity isolation, safe return destinations, CSRF, legacy identity rejection and fail-closed provider errors. This is a usable, repeatable isolated application test setup; it is not a persistent hosted UAT environment. No production database, R2, Stripe or provider secrets are needed.

The existing opt-in development-provider harness remains under `scripts/acceptance/`: `development-accounts.mjs`, `clerk-browser.mjs`, `clerk-password.mjs`, and `clerk-signup.mjs`. Its 9 September results are historical, not rerun in CP1. Before using it again, use only the existing dedicated TNGO development instance, fresh development keys in private ignored files, a separate local application/database and fresh labelled accounts. The account script creates four provider users but does not seed their local grants; do not mistake account creation for complete environment setup. Browser scripts require explicit `TNGO_PLAYWRIGHT_MODULE`; signup also requires `TNGO_CLERK_TESTING_MODULE`. Follow the [official Clerk Playwright setup](https://clerk.com/docs/guides/development/testing/playwright/overview). Production bot protection must remain enabled. Clean up only the labelled temporary users and private state after the run.

The live read-only browser probe reused the existing TNGO Playwright installation. Chromium initially failed because `libatk` was missing from its search path; supplying the existing TNGO browser library directory resolved launch. This is a host dependency, not an application or production failure. New runners must provide compatible browser system libraries. No Windows/OneDrive path is required.

## Open acceptance issues / dependencies

| ID | Priority / state | Affected journey and evidence | Closure / owner |
| --- | --- | --- | --- |
| CP1-01 | P1 readiness gate — pending human acceptance | Live email/password signup, real verification inbox, normal login, return-to and sign-out have not been completed in this task. Earlier production ticket and development test-OTP acceptance are insufficient. | Owner/testing lead: complete the live script below with owner and external learner accounts; record role/status results without secrets. |
| CP1-02 | P1 readiness gate — recovery unverified | Initial form has no reset link; subsequent account-specific recovery and real mail were not attempted. No confirmed implementation defect yet. | Owner/testing lead: enter their own email, continue through the provider's account-specific choices, complete recovery, then normal login. If recovery cannot be reached, capture non-sensitive screen/step and return to a bounded CP1 follow-up for a fix. |
| CP1-03 | P1 for advertised Google testing — eligibility/consent pending | Google entry reaches real Google login; approved tester identities and completed callback are unverified. Owner has no connected Google account. | Owner manages restricted test users; an eligible tester completes real consent. Do not expand consent audience. |
| CP1-04 | P1 for live role UAT — scoped account/data acceptance pending | Local roles pass; no external/instructor/brand roster or current signed-in hosted grant acceptance was supplied. | Testing lead assigns intended identities; reuse existing grants and owner-approved invitations. Verify allowed and denied workspaces. CP3 handles approved real course and Stripe-test data. |

These are acceptance gaps, not claims of confirmed account vulnerabilities. No production workaround, account reset or permission widening was applied.

## Live acceptance script for the account holder

1. In a fresh browser profile, open `https://tngotv.com/sign-in?return_to=%2Facademy%2Flibrary`. Sign in with the existing account, complete any email challenge in your own inbox, and confirm the intended library destination. Do not paste credentials or codes into the task.
2. Open Account and each workspace appropriate to the role. A learner must not gain Studio access; a channel member must not gain another channel or owner access. Record expected versus actual results.
3. Sign out, then use Back/reload and visit Account/private API routes. Confirm private access is denied; sign in again and verify normal access returns.
4. An external tester registers their own email through signup, verifies the actual received message, and confirms learner-only account access. Use a password meeting the current 15-character minimum.
5. Exercise password recovery for an account you control and verify that the new password works. Record whether old sessions remain active or are revoked; do not infer this from local expired-JWT tests.
6. An approved Google test user completes Google consent and returns to TNGO. Record role and destination; stop if eligibility is rejected rather than changing the consent audience.

Record date/time, live version, role, browser/device, route, expected result, actual result and issue ID. Never include passwords, OTPs, session cookies, reset links or OAuth URLs with query strings. Real expiry over the configured lifetime and physical-device browser coverage remain unobserved.
