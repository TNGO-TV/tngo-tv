# CP6-C-SO4 — Drive OAuth callback acceptance

Completed one bounded Studios & Operations checkpoint from clean `ed12c4f10776f3dbbd5530e8b1c695d88c6f882f` on `codex/tngo-studios-operations`. The commit containing this handoff is the checkpoint commit: `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO4.md`.

## Fixed locally

**SO4-F01, P2:** valid Google consent-denial and provider-error callbacks contain an error and state, without an authorization code. The handler required a code, returned `callback_invalid`, left the state pending and left the connection `authorization_pending`. It now accepts either a code or an error, validates the same signed cookie/owner/organization/state binding, atomically consumes the state, and handles provider errors without calling Google. Denial stores `DRIVE_OAUTH_DENIED`; other errors store the existing `DRIVE_OAUTH_FAILED`. Both use the existing `not_connected` redirect and clear the cookie. Provider error descriptions are never stored or echoed. Mixed code/error callbacks remain invalid.

[OAuth 2.0 section 4.1.2.1](https://www.rfc-editor.org/rfc/rfc6749#section-4.1.2.1) specifies error callbacks with the original state. Consuming a validated error callback is the local lifecycle fix; the specification reference does not itself establish hosted acceptance.

Changed source: only `GET` in `app/api/studio/drive-migration/oauth/callback/route.ts`. Added `tests/drive-oauth-routes.integration.test.mjs`, this handoff, validation JSON and the two-row coverage CSV; appended the checkpoint register. Start handler, shared auth/helpers, schemas, migrations, Worker, hosting manifest and package files are unchanged. No cross-owner contract edits. Central Command should note the new persisted denial code and changed valid-error redirect when integrating.

## Evidence

The corrected fixture suite reproduced two failing error-callback cases out of twelve before the fix; all twelve pass afterward. The fixture setup itself was corrected for immutable expiry, seeded audit records and deterministic concurrent reads before recording that reproduction.

Actual POST/GET TypeScript handlers execute real SQL against all migrations in isolated in-memory SQLite with foreign keys and a transactional D1 adapter. Real application helpers perform state hashing, PKCE, HMAC cookie verification, token-response validation and AES-GCM token storage/decryption, using synthetic keys. Only identity, environment, clock and HTTP provider transport are substituted. Concurrent callback reads are synchronized before consumption to exercise `state_used` deterministically.

Coverage: owner/same-origin invocation and configuration denials; read-only scopes and secure cookie; malformed/missing/tampered bindings; wrong actor/organization; expiry/revocation; successful encrypted persistence; sequential and concurrent replay; valid and forged denial/error; token exchange failure; missing refresh token/incomplete scope; atomic rollback on connected-audit failure. No transfer runs are created by success. Existing source-exclusion tests remain in the full suite.

Required full validation and source hashes are recorded in [validation evidence](evidence/CP6-C-SO4-validation.json). Node 22.22.1 Linux; existing SO2 installation reused; lockfile unchanged. Type/lint/build/tests use local bindings. Lint/build warnings remain recorded, with no claim of warning-free validation.

## Limits and next task

Read-only Sites check: active, latest version 77. No deployment, account connection, import, production write, live credential access, provider activation or messages. Shared owner authorization remains substituted, so this is handler contract evidence, not real account acceptance. SQLite emulates D1 transactions; Google transport is simulated. Hosted connection/consent/replay acceptance remains Central Command's gate. Existing provider/configuration/DB exception behavior outside the changed error branch is unchanged. Independent overlapping authorization attempts and hosted cookie/session behavior are not established by this checkpoint.

Next bounded checkpoint **CP6-C-SO5**: reconcile Drive migration status GET and POST pause/resume controls only. Map existing tests, then exercise owner/same-origin denials, private status projection, expected-version conflicts, legal/illegal transitions and transactional audit rollback with isolated migrated SQL. Fix demonstrated defects only. Exclude transfer start/advance, real imports and provider activation; schedule those separately. Preserve read-only Drive access, `01. Strategy` and both excluded Grayboe demand files, private defaults and test-only Stripe. Coordinate shared contract changes before edits, run applicable checks, save one handoff and stop. Prior off-host, retention, alert and hosted-media gates remain open with their existing dependencies.
