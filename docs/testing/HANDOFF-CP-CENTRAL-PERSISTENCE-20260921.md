# Central shared policy persistence checkpoint — 21 September 2026

Local checkpoint only. No deployment, hosted migration, policy publication, requirement activation, backfill, role change or import. Native Site metadata freshly confirmed active/public/v86 at the start. Candidate review hashes remain unpublished. The checkpoint commit is the commit containing this handoff (`git log -1`).

## Source and scope

Workspace `/srv/ammosync/workspaces/tngo-central-so4`, existing branch `codex/central-policy-integration-20260921`, clean starting HEAD `33328bb`. Central history and all three integrated owner packages are preserved. No other owner checkout changed. Existing Node22.22.1 dependencies reused; lockfile, hosting identity, DB/BUCKET bindings and Worker routing unchanged.

Implemented one bounded persistence checkpoint:

- Drizzle schema, generated `0035_policy_receipt_persistence.sql`, matching snapshot/journal; inspected numbering after0034. Six new tables only, with appended explicit SQL integrity triggers; no seed/backfill. Immutable releases hold exact document bytes/hash tuples; independently versioned immutable templates hold wording and required actions. Requirement generation increments forbid stale/ABA reuse.
- `lib/server/policy-acceptance.ts` exports shared request handlers for presentation and submission plus current-status checking. Presentations are actor/purpose/stable-scope/party-bound, expire after15 minutes, and have a30-active-presentation actor limit. Issuance verifies published exact hashes/actions/templates. Verified Clerk context only; no legacy header/email-only fallback. Creator roles are resolved from active scoped memberships/workspaces and explicitly Clerk-bound owner authority.
- Single-statement receipt persistence: conditional batch insert guards the current requirement, expiry, snapshot, actor/scope and live channel authority. An AFTER INSERT trigger creates every document receipt atomically; failure rolls back the whole batch. Exact response, server IDs/millisecond UTC timestamps, request digest and creator confirmations/party are immutable. Duplicate actor/key or presentation writers cannot append to another writer's batch. UPDATE/DELETE/REPLACE safeguards preserve historical records and requirement generations, including secondary uniqueness replacement.
- Every retry reauthenticates/reauthorizes. Same actor/key/canonical request returns the original200 response, including after requirement changes; first write201. Changed body conflicts. A separate current-status read is required before continuation; old replay does not satisfy new requirements. Final SQL binds the stable channel ID as well as slug, preventing concurrent slug reassignment from changing entity authority.

## Concrete owner interface

Read `CENTRAL-POLICY-PERSISTENCE-ADAPTERS.md`. This is the tracked service handoff for Accounts and Studios; no messages were sent or tasks dispatched.

Account target is `{purpose:'account'}`; creator target is `{purpose:'creator',channelSlug,representedParty}`. `presentPolicyAcceptance` returns a wrapper with `required` and `presentation`; unwrap for the form. `submitPolicyAcceptance` consumes the original Request. `policyAcceptanceStatus` checks current requirements independently. Preserve service status/error/cache headers. Assigned HTTP routes remain unregistered until the owners mount them.

Studio must collect/freeze the normalized represented party **before** issuing its presentation; the old prepared form collects it afterward and must change before mounting. Party edits require fresh presentation and cleared confirmations. Both owners must display the server's immutable template wording instead of treating old hardcoded component wording as final Legal copy.

## Evidence and limitations

Evidence: `evidence/central-policy-persistence-20260921/`, with source hashes and exact results in `validation.json`.

- Full required `node scripts/cloud-verify.mjs`: Site identity, type-check, lint, production build, **469/469 tests across63 files**;68 existing lint warnings, zero errors.
- **17/17 new shared-handler integration cases**, applying every local migration to SQLite with foreign keys enabled. Includes current release change at write boundary, same/different competing keys, one presentation/two keys, lost response and historical replay, actor-scoped keys, cross-account/channel/party/template/origin denial, expired presentation, bounded issuance, verified scoped admin/owner and revocation, rollback on injected second-document failure, immutable REPLACE prevention, and concurrent channel-slug reassignment. Local synthetic principals; actual shared handlers and SQL, not stubbed receipt responses. Concurrency is deterministically interleaved local SQLite statement execution, not a hosted D1 load test.
- Existing prepared account component: **36/36 browser observations**. Studio component/local-handler harness: **19/19** on isolated rerun. Initial Studio run passed18/19; the manual channel-refresh error alert timed out at1200ms during concurrent validation. Initial JSON/log retained as `studio-attempt1` and `studio-ui-attempt1.log`; unchanged harness passed when rerun without concurrent build. No product change was made for that timeout.
- These browser harnesses still use synthetic policy responses; they do not claim end-to-end mounted receipt persistence or real account-holder assent. Shared persistence evidence is the separate migrated-SQL handler suite. No new public layout work or physical-device/browser-zoom/screen-reader acceptance is claimed.

Reproduce from Central root:

```sh
node --test tests/policy-persistence.integration.test.mjs
TMPDIR="$PWD/.sites-runtime/central-policy-persistence" node scripts/cloud-verify.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/account-policy.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs TNGO_STUDIOS_EVIDENCE_DIR=.sites-runtime/central-policy-persistence/studio node scripts/verify-studios-ui.mjs
```

## Next checkpoint and remaining gates

`NEXT-RUN-PROMPTS-POLICY-PERSISTENCE.md` supplies account/Studio mounting, Central integration and conditional hosted-acceptance briefs. Accounts and Studios can now prepare their adapters against this concrete service; Central integrates their commits. Keep all requirements inactive and use synthetic releases only in isolated tests.

Legal still decides final account document/actions and template wording, actual effective-date release bytes, mailbox/provider/privacy/retention/deletion and reporting facts. Append-only integrity is not a permanent retention decision. Future authorized publication must register final immutable records and synchronize public archived delivery and published pointer; do not activate the September14 review bundle. Production D1 migration and hosted acceptance require the applicable separate publication/environment authorization. Actual account holders must choose their own boxes, with reload/replay/current-requirement and owner/admin/member/outsider/private-media evidence. Physical devices/accessibility/native tracks remain open.

Checkpoint ends here. v86 remains live. No acceptance requirement has been activated.
