# Academy & Accounts finishing handoff

**All five finishing points executed locally. Not ready for broad invited testing yet; ready for Central's hosted acceptance pass.** Remaining gates below concern the actual hosted identity/media/payment/device experience, not an account reset or another fixture checkpoint.

Implementation commit: **`a12df12`** (`Finish Academy account entry and verify framework persistence journey`). This handoff/evidence is in the following documentation commit; use `git log -2 --oneline` to identify both. No deployment, production migration, account reset, recovery message, upload, enrollment, opportunity opening, course publication, payment or provider change was performed.

## 1. Released baseline and finite scope

Fast-forwarded clean AA18 `55d7856` to integrated v81 `49b84525c00ff458186bf6206ef0a19895511541`, preserving all history. Read the current release JSON, fresh-backup handoff, three-owner ownership instructions, AA16 matrix and AA18 handoff. Read-only Site metadata confirmed active **version 81**, `https://tngotv.com`. Fresh verified backups remain Central's existing evidence; no duplicate capture/reset/password-export prerequisite was created. No other owner's workspace was modified.

The [reconciled route register](FINISH-ACADEMY-ROUTES.csv) covers all **49** inherited routes and verifies every source file exists: accounts 6, authoring 11, commerce 7, devices 4, discovery 5, layout 3, learner 5, marketing 2, media 5 and pricing 1. It separates current local findings from acceptance requirements. It does not claim every route/method was newly exercised in a browser. AA3–AA18 evidence is retained for unchanged UI; the required integrated full suite provides current regression coverage.

Finite engineering findings:

| ID | Defect and disposition |
| --- | --- |
| F1 | Activation JSON `null`, missing/non-string code or array could throw before validation. Fixed: stable 400 validation response after unchanged authorization. |
| F2 | Activation lacked a session-required return path, and the shared safe-destination filter discarded `/activate?code=…`. Fixed: owner sign-in link preserves normalized code through signup/sign-in destination props; only exact `/activate` is added to the allowlist. |
| F3 | Activation accepted malformed 2xx payloads as approval and allowed code edits while approval was pending. Fixed: validate explicit approval shape, lock pending input, preserve code/error for retry; key form by query code to reset on a changed destination. |
| F4 | Malformed account-access payload could crash workspace navigation; an aborted result could still write access state. Fixed: validate workspace shape/known destinations and ignore aborted results; per-user state continues to prevent cross-account links. |
| F5 | Sign-out/switch-account rejection was unhandled and invisible. Fixed: visible retry errors, retained account, pending sign-out lock. |

No additional reproducible lifecycle/commerce defect remained in the exercised paths. Unfinished product capabilities are explicitly bounded decisions D1–D4 below, not inferred features to implement without policy.

## 2. Account entry and activation

Changed application files/routes:

- `app/account/account-panel.tsx`: `/account`, sign-in/signup SDK destination props and account switching/Studio-entry presentation.
- `app/activate/activation-form.tsx`, `app/activate/page.tsx`: `/activate`.
- `app/api/v1/device-authorizations/approve/route.ts`: POST approval validation; owner-only policy unchanged.
- **Shared integration surface:** `lib/auth/customer.ts::safeAccountReturnTo`, adding exact `/activate` only. Central should integrate this narrow change with other owners' navigation changes.

[Account component evidence](evidence/FINISH-ACADEMY/accounts.json): **18 observations**, at 390 and 1440px, zero uncaught page errors. Actual React components, intercepted requests and synthetic Clerk hooks verify viewer/owner workspace presentation, malformed permission recovery, session switch, failed logout/switch retry, loading/signed-out UI, signup/sign-in safe destinations, unconfirmed activation success and pending/error retention. SDK props are evidence of integration configuration, not proof of Clerk signup/recovery delivery or successful real logout.

[Framework evidence](evidence/FINISH-ACADEMY/framework.json) includes actual activation HTTP handlers for missing/malformed/invalid code, anonymous 401, learner 403, missing 404, conflict 409, expired 410 and a single isolated approval followed by denied replay. SQL asserts exactly one device and one approval audit. Browser activation errors retain the submitted code and session-required sign-in destination. [Expired-state screenshot](evidence/FINISH-ACADEMY/activation-expired.png) was visually inspected. No real device was approved.

## 3. Full Academy journey and persistence

**11 framework scenarios passed**, using actual local Vinext HTTP/RSC routing, actual authorization helpers, all migrations and in-memory SQLite with a D1-compatible transactional adapter. Trusted legacy identity headers and the Stream transport are explicit fixture boundaries. No API response interception substitutes for the Academy handlers in this runner. It is not a deployed Worker or verified Clerk session.

Verified chain: course create/replay/conflict → resources/module/article lesson → stale-save rejection → trailer reservation/retry identity → quarantine → completed technical screening requiring manual review → explicit isolated owner approval/attachment → course submission → owner-only review → approval remains unavailable → explicit publication in isolated SQLite → enrollment/replay → protected article → progress event replay → actual learner reload → library shows completion → second account sees no course. Public course detail excludes protected article text. Actual `/course-studio` renders using its session HTTP route.

Wrong account and wrong-course progress calls fail without exposing content. Media private inventory denies other accounts. Reservation retry creates exactly one synthetic provider reservation; changed file under the same key conflicts. No video bytes were transferred or decoded: the lesson is an article and the trailer transport is synthetic. Provider readiness/privacy metadata and manual-review confirmation are test inputs, not a human content-review result.

Opportunity implementation/audit and historical replay code are unchanged from v81. Existing authoring tests and AA18 remain the evidence; no opportunity was created or opened by the new framework run.

## 4. Commerce and decisions

The current focused paywall integration suite passed against actual local handlers, signed HMAC events and migrated SQL, with synthetic Stripe retrieval/checkout transport. Verified locked checkout; same-key retry; forged signature denial; paid access; duplicate-event idempotency; wrong account; full refund and dispute access loss; delayed unpaid completion remaining locked; signed async success; failed/expired orders permitting new checkout; wrong amount denial; progress retention through refund/repurchase and paywall changes. Return/cancel-page polling does not grant access or authoritatively cancel a still-open provider session. AA9's checkout display evidence is reused for unchanged status UI.

These assertions are **not actual Stripe test lifecycle evidence**. Current entitlement checks, not a return URL/client state, authorize learning. Already issued playback URLs have the limitation below.

See [exact shared contracts and decisions](FINISH-ACADEMY-CONTRACTS.md):

- **D1:** persisted percentage/completion is implemented; exact-timecode resume is not. Central chooses percentage-only pilot or commissions the additive position/media-revision contract.
- **D2:** device approval remains owner-only. Central chooses owner-only TV pilot or commissions learner pairing policy across Academy/Public.
- **D3:** Stream tokens last up to two hours after issue. Revocation prevents new authorization/token requests; it does not immediately invalidate an existing token or buffered content. Central accepts that pilot window or commissions renewal/TTL work with Studios/Public.
- **D4:** before financial launch, Central/Studios agree the proposed transactional payment-transition outbox and append-only accounting contract. No fee/share policy or payout implementation was invented. Not a free-course pilot blocker.

No schema/migration is required for the shipped fixes. Shared upload/provider helpers and Stripe authority are unchanged; optional resume/token/accounting proposals have exact fields, replay/error behavior and owners in the linked document.

## 5. Validation and reproducibility

[Validation manifest](evidence/FINISH-ACADEMY/validation.json) records exact committed file hashes and evidence boundaries. Browser reports were generated on the uncommitted candidate above v81; their `sourceCommit` is that baseline HEAD. The manifest maps the tested implementation to `a12df12` rather than implying v81 already contains these fixes.

- [Full cloud verifier](evidence/FINISH-ACADEMY/cloud-verify.log): Site identity, typecheck, lint, production build and **53 test files passed**. 68 existing lint warnings, zero errors. No deploy/data operation.
- [Focused tests](evidence/FINISH-ACADEMY/focused.log): Clerk identity/redirect, paywall, lifecycle and Studio workflow files passed.
- Both new acceptance runners passed; final script-only lint and `git diff --check` passed. Initial harness failures were corrected fixture taxonomy/method/heading expectations and Chromium temp-storage crashes. The successful run uses a repository disk-backed temporary browser profile; no application workaround was added for those harness issues.

From repository root, Node 22.13+ with dependencies installed:

```sh
node --test tests/clerk-customer.integration.test.mjs tests/academy-paywall.integration.test.mjs tests/academy-lifecycle.integration.test.mjs tests/studio-workflows.integration.test.mjs
TNGO_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/acceptance/academy-finish-accounts.mjs /tmp/accounts.json
TNGO_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/acceptance/academy-finish-framework.mjs /tmp/framework.json
node scripts/cloud-verify.mjs
```

Use isolated Playwright installation; no provider keys needed. Framework binds only loopback port 5194, uses empty fixture env directory and in-memory DB, substitutes Stream methods and blocks external browser requests. Browser/component runner intercepts all network. Allow local Chromium execution in restricted environments. Local DB disappears on exit; test browser profiles are removed on close. No hosted cleanup is needed for this run.

## Invited-testing verdict and smallest remaining actions

**Not ready for broad invited testing.** No new local engineering blocker is known in the verified scope, but hosted gates cannot be closed by these fixtures. Central can now coordinate this finite acceptance pass instead of another broad fixture checkpoint.

| Gate | Concrete missing evidence | Single next owner action |
| --- | --- | --- |
| H0 — candidate release | Fixes are local commits, not v81 live source. | Central integrates these two commits, validates the combined candidate and uses its publication authority to release it. |
| H1 — account/inbox | Real hosted signup/sign-in/recovery/logout, verified roles and return-to have not been accepted. | Account holder joins one Central-guided session using a disposable inbox they control. |
| H2 — hosted course/media | No real cleared video decoding, authenticated course reload or hosted rights/review chain accepted. | Content owner designates one rights-cleared short test video/course and authorizes Central's supervised test. |
| H3 — paid track only | Actual Stripe-test checkout and signed provider refund/dispute delivery not accepted. | Central schedules one authorized Stripe **test-mode** lifecycle using the nominated test course. |
| H4 — television track only | Physical pairing/remote input/playback/revocation not accepted; learner policy undecided. | Central chooses owner-only TV acceptance or commissions learner pairing before inviting learner-device testers. |

D1/D3 are pilot-scope decisions, not claims of broken percentage progress or instant revocation. Record acceptance of those limits before inviting users with contrary expectations. H3/H4 do not block a deliberately scoped free browser-course pilot once H0–H2 and its declared limits are accepted. Existing backups/customer resets/password export are not blockers.

### Short hosted checklist — no DevTools

Central supplies direct links, does setup/observation, records release number/time and sanitized results. The account holder only performs credentials, inbox and viewing actions.

1. Open the supplied `/sign-up?return_to=%2Facademy%2Flibrary` link in a fresh browser profile. Use a **new disposable address the holder controls**, complete the displayed verification, confirm Library. Sign out, then sign in from a supplied course/Studio link; confirm the intended destination. Viewer sees Library and no privileged workspace; the nominated instructor/owner sees only its assigned Studio links. Open a denied Studio URL as viewer and confirm no workspace content. Never use an existing owner's password in shared notes.
2. For recovery acceptance, holder uses the deployed sign-in form's **Forgot password** action for that disposable account if password recovery is offered, retrieves the code privately and confirms the recovery screen. Stop before changing a password unless that disposable-account action is separately authorized. If the configured method is email-code sign-in, record that method; do not enable password/social providers to satisfy a script. Sign out and reload the protected link to confirm denial, then sign back in to confirm return-to. No production-account reset is a prerequisite.
3. Instructor uses the designated course, saves a draft/curriculum and reloads. For the separately authorized media test, use the short rights-cleared video, wait for processing, and have the owner watch the whole private preview and record rights/review. Confirm unreviewed/approved-but-unpublished content is absent publicly. **Central alone coordinates explicit release** of the designated acceptance course. Learner enrolls, reads/watches, saves percentage/completion, reloads Library and the lesson; second isolated account confirms denial. Do not claim second-accurate resume.
4. Paid track only: Central verifies test mode first and provides the configured Stripe test method. Holder cancels one checkout, then completes one test checkout. Wait for confirmed access, reload, then Central coordinates test refund/dispute evidence and checks new lesson/token denial. Never use a real card or infer payment from a return page. Record that a previously issued video URL may remain usable until its two-hour expiry.
5. TV track only: under Central's chosen policy, holder reads the code on a television they control and opens the supplied activation link. Observe short/missing/expired/reused-code feedback and owner-only denial. Only in the separately authorized TV session approve the designated test device, test remote navigation/playback and have Central revoke it afterward. Do not pair an unrelated device.

Safe materials: two distinct disposable learner identities plus explicitly assigned instructor/owner roles; one short non-sensitive, correctly labelled video with written rights and no unlicensed music or identifiable bystanders; a clearly labelled test course; test-only checkout method. No Drive exclusions are relaxed, no real opportunities/brand influence, no live payment or customer content.

Future hosted cleanup: Central maintains a named acceptance-record inventory, closes test sessions, revokes test devices and grants, withdraws/archives the designated course and private media according to supported operations, and reconciles test orders/refunds without deleting audits. Confirm the public catalogue no longer exposes test material. Account holder controls any disposable-account deletion; never bulk-reset/delete existing accounts or alter backups. Provider/media removal, if needed, remains a separate explicit Central/Studios action.
