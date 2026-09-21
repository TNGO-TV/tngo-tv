# AA policy checkpoint — 21 September 2026

**Contract and independent account flow prepared; shared review/integration pending. Not a deployed policy acceptance system.** Central is task `01a0c3c3-57b3-7850-9d24-7d94507f105b`.

## Source and scope

Preserved Academy `410ffe7` and shipped work. Created `codex/aa-policy-acceptance-20260921` in the assigned `tngo-tv-current` checkout and fast-forwarded non-destructively to released v86 `85d75253c08ad557d698b3206a480f24098c9e96`. Site metadata freshly confirmed active/version86. The read-only policy candidate `2d1ed1a` was not merged, changed or published. No other owner's checkout changed. This handoff and its implementation/evidence are saved in the containing checkpoint commit (`git log -1` after commit).

## First deliverable: review-ready shared contract

[AA-POLICY-CONTRACT-PROPOSAL.md](AA-POLICY-CONTRACT-PROPOSAL.md) specifies:

- Verified server actor, immutable document key/version/hash, server UTC timestamp, explicit individual assent and separate privacy acknowledgement.
- Published registry/presentation binding, transactionally complete receipt sets, replay hashing, original timestamp on exact retry and no historical acceptance backfill.
- Existing same-origin/CSRF protection, no caller actor/timestamp fields, 401/403/409/503 behavior and no-store responses.
- Separate optional tracking preferences, separate creator/entity scope, and separate per-asset rights declarations. No role/entitlement/publication grant follows from assent.
- Shared persistence proposal and exact GET/POST shapes; Central assigns schema/migrations and decides server gating/required documents with Legal/Studios.

**Review status: not approved.** This task can read/wait for tasks but has no send-message tool. The proposal is available at the linked path for Central; no message delivery or review is claimed. All continuing work was independent of approved persistence.

A concrete shared gap was found: Central's candidate renderer has hashes but no immutable version/hash selector. The prepared component's exact revision links must not be enabled until Central supplies archive resolution and mismatch/unknown-revision 404 behavior. The candidate's proposed 14 September effective date/hash set must be regenerated for the actual release; no old hashes are activated here.

## Independent account-flow implementation

`app/account/policy-acceptance.tsx` exports a **prepared, unmounted component** with a typed save adapter boundary; `policy-acceptance.css` supplies scoped keyboard/reflow styling. No production caller imports it, no endpoint is registered, no current account/Clerk flow is gated and no receipt table/migration is created.

- All choices start unchecked. Terms-style assent and Privacy acknowledgement have different wording/actions. No automatic acceptance from viewing or account age; no tracking-storage changes.
- Document version/hash displayed; exact revision link constructed. Invalid presentation, wrong actor or Privacy-as-assent prevents a form from appearing.
- Pending save locks edits; network/unconfirmed response retains choices and identical idempotency key. Changing choices starts a new request identity.
- Session-required clears choices and offers account sign-in. Expired/changed presentation clears choices and requires review reload.
- Account, presentation or document tuple change remounts the review. A late response to a previous account cannot confirm the current one.
- Success requires matching actor, presentation, complete document tuples and server timestamp fields; malformed/foreign receipts cannot show recorded status. The client is not an authorization boundary: server validation/persistence remains Central's required integration.
- No continuation is automatically authorized by a receipt. Parent/server must recheck the current published requirement before granting continuation. Sign-out, account/support/privacy access must remain available without assent.

The only reproduced UI defect in this new component was enlarged-text fieldset overflow, fixed using scoped min-inline-size/wrapping. No shipped account behavior changed.

## Evidence and repeatability

[evidence/AA-POLICY/browser.json](evidence/AA-POLICY/browser.json): **30 focused browser observations** at 390/1440px. Includes checkbox separation/no automatic write, exact payload fields, retry identity, expiry/version/session resets, pending/late response, wrong actor/hash/missing receipt/time/empty-success rejection, keyboard and doubled computed font sizes. All passed, zero uncaught page errors and no horizontal page overflow. Mobile enlarged-text screenshot visually inspected.

These are actual React component interactions with synthetic identities/presentations/save results and fully intercepted network. They do **not** establish real Clerk authentication, immutable policy delivery, API authorization, D1 receipts, consent-provider enforcement or hosted account acceptance. No generic old checkpoint suites were replayed as new functionality.

Full required verifier after component/CSS edits: Site identity, typecheck, lint, production build and **59 test files passed**, with existing lint warnings and zero errors. Current Clerk authentication regression file passed separately, using its existing isolated SDK/signature fixtures. Final harness-only lint passed after fixture styling/actor-case adjustments. See [validation.json](evidence/AA-POLICY/validation.json), [cloud-verify.log](evidence/AA-POLICY/cloud-verify.log), and [auth-regression.log](evidence/AA-POLICY/auth-regression.log). Source hashes identify the exact new implementation/harness.

Reproduce from repository root:

```sh
TNGO_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/acceptance/account-policy.mjs
node --test tests/clerk-customer.integration.test.mjs
node scripts/cloud-verify.mjs
```

Use Node22.13+ and an isolated Playwright install. Scratch/browser profile is disk-backed under ignored `.sites-runtime/aa-policy`; no provider keys or hosted bindings. Browser contexts close after each case. There are no production receipts/accounts/devices/uploads to clean up.

## Native contract review and preserved boundaries

[AA-POLICY-NATIVE-REVIEW.md](AA-POLICY-NATIVE-REVIEW.md) reviews the app owner's proposed `/api/mobile/v1/*` Clerk bearer boundary. Actual claim/audience agreement and adapter implementation remain pending. Existing `/v1/*` OpenAPI describes opaque paired-device bearer and must not be mistaken for mobile Clerk authorization. No relaxed web origin checks, Worker edits or provider configuration.

Percentage/completion progress remains distinct from exact timecode resume. TV approval remains owner-only. Issued playback grants may last up to two hours; no immediate revocation claim. Stripe remains test-only. No shared auth helper, schema, migration, policy copy/date/hash, legal renderer, global layout or dependency changes in this commit.

## Exact remaining gates / three-person verdict

**Not ready to claim exact-version policy acceptance or complete three-person Viewer/Academy/Studio acceptance.** This bounded checkpoint is ready for Central contract review and integration planning.

| Gate | Owner's next action / evidence required |
| --- | --- |
| Shared agreement | Central reviews the linked contract with Studios/Legal; confirms required account documents/actions, wording/template revision, receipt envelope and migration owner. |
| Immutable release and persistence | Central finalizes actual-date policy manifest, archived revision routes and shared transaction/schema; integrates account/creator adapters and server enforcement. Must prove atomic writes, stale-manifest rejection, authenticated cross-account denial, exact replay and original timestamps against the integrated DB. |
| Real account assent | After release authorization, one designated tester signs in, opens exact policy links, chooses individual boxes and records once; reload and a fresh session show the same receipts. Central verifies stored actor/hash/server time against released bytes. No DevTools or copied session tokens required. No assent may be created for absent testers. |
| Changed version and privacy separation | In an authorized test environment, Central changes a manifest and confirms old receipt remains historical, new choice is unchecked, stale POST writes nothing, and rejecting optional tracking still allows policy acknowledgement. Inspect actual network/storage/provider behavior separately; these UI fixtures do not prove tracking compliance. |
| Three real roles | Central coordinates separate viewer, scoped Academy and scoped Studio sessions using the existing team script. Verify return-to/logout/session switch, wrong-channel/account denial, private approved-media playback and learner percentage/progress/library reload. This task had no actual tester session and performed no such hosted actions. |

Hosted checks need the designated account holders for credentials/inbox and explicit assent; do not share owner sessions, reset accounts, request DevTools, backfill receipts or create broad grants. Use existing approved media where possible, preserve blocked marketing editions and all backup archives. No imports, real billing, physical-TV proof or native-device proof follows from this checkpoint. Central alone integrates and publishes; **no deployment performed**.
