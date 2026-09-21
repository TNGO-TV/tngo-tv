# Studios — exact-version agreement and asset-rights checkpoint

21 September2026. Central task `01a0c3c3-57b3-7850-9d24-7d94507f105b`. One bounded local checkpoint; no deployment. **The per-asset rights fixes are implemented and verified. Creator/entity assent UI and receipt matching are prepared but deliberately unmounted: shared durable receipts, immutable policy delivery and final published hashes still require Central integration. No new-policy acceptance has been recorded.**

## Baseline and preservation

Read Central's21September handover, ownership, current release pointer, prior FINISH-STUDIOS and STUDIO-TEAM-READINESS handoffs. Reused assigned readiness workspace on isolated branch `codex/studio-agreements-20260921`, based on shipped v86 `85d75253c08ad557d698b3206a480f24098c9e96`. Prior main `fdc97f8` and readiness `d802fb6` histories remain. Policy candidate `2d1ed1a` was inspected read-only and remains unpublished; it was not merged into this candidate.

Implementation commit: `ed230dd`. A follow-up evidence commit corrects the browser fixture selector and saves the complete passing receipts; see `git log -1` for that checkpoint tip.

## Completed implementation

1. Prepared `app/brand-studio/creator-agreement-acceptance.tsx` and `lib/domain/studio-creator-assent.ts`. Named individual/organisation, explicit capacity and authority, unchecked affirmative agreement, exact creators/terms/community identities, published-presentation requirement and response matching to verified actor identifier/channel/entity/template/document set. Same-body retry retains its key. Invalid success is not a receipt. Session/conflict failures clear assent and stop retry until refresh. Actor, entity, template or document-byte changes remount/reset the form; late old-account results do not confirm another account. No privacy/tracking consent, compensation or public licence is inferred. No API route/nav/persistence adapter was activated.
2. Fixed the **actual rights transaction race** in `app/api/studio/media-uploads/[uploadId]/rights/route.ts`: two requests read the same declaration version; the loser returned409 but previously updated the winner's upload rights summary and processing job. All dependent updates now require the declaration inserted by that request. Concurrent tests demonstrate exactly one successful revision/audit and consistent current flags/job. Existing public-approval revocation remains independent.
3. Rights revisions now explicitly hash server-resolved uploadId/assetId/mediaId in their declaration JSON, and the insert rechecks the same asset/media identities inside the transaction. Existing rows are not backfilled. Malformed object/string inputs return400 rather than causing unchecked property/trim exceptions.
4. `brand-media-rights-editor.tsx` resets state when upload or declaration version changes, displays the exact upload/revision, requires a fresh asset review, clears that confirmation when permissions are edited, validates the save acknowledgement and prevents replay after a confirmed save whose refresh fails. The creator agreement remains a separate flow; legacy workspace terms strings are never shown as proof of new-policy assent.

## Contract coordination and shared impacts

Read Academy's current `docs/testing/AA-POLICY-CONTRACT-PROPOSAL.md` in its assigned checkout. Aligned presentationId, documentKey/version/sha256/action, idempotencyKey, verified accountUserId, recordedAt, receipts array, immutable revision links and exact retry semantics. Studios adds entityType/entityId, representedParty, templateVersion and capacity/authority. The proposed minimum accepting role is scoped brand_admin/owner, subject to Central review; existing asset-rights permissions are unchanged.

[Tracked contract review request](STUDIO-ASSENT-CONTRACT-PROPOSAL-20260921.md) is mirrored at Central coordination `TNGO-STUDIOS-ASSENT-CONTRACT-PROPOSAL-20260921.md`. No cross-task send tool is available. This is a discoverable proposal and observed Academy alignment, **not Central approval or a claim of delivered task messaging**.

**No shared schema/migration, Worker/auth helper, account route, policy renderer, package/lockfile, hosting binding or production setting changed.** Central still owns receipt storage/migration numbering, atomic published-registry validation, immutable revision serving, accepting-role/party rules and rollout for legacy material. Legal's candidate incorporates Terms and Community; all three exact documents are shown by the prepared form. Final effective date/hashes and presentation wording/template need review. `/legal/{key}?version=…&sha256=…` requires exact archived resolution; the current candidate renderer does not establish that contract.

Existing rights POST response stays unchanged. Request validation adds400 for malformed scalar/null/type input. New declaration JSON adds `uploadId`, `assetId`, `mediaId`; its SHA is calculated over the resulting exact JSON, while historical JSON/hashes remain untouched. This is a media declaration, not the new shared legal receipt or a complete public-licence schedule. Receipt linkage and richer licence fields await the agreed contract; no implied worldwide/perpetual/public permission is added.

## Validation and evidence

`node scripts/cloud-verify.mjs` with disk TMPDIR passed Site identity, type-check, lint, production build and **449/449 tests**. Expanded browser harness passed **19/19 scenarios** after correcting one fixture-only exact-label selector. The initial18/19 result was caught by the evidence validator; no application change was needed for the rerun. Four new real-handler/migrated-SQL cases cover malformed input, immutable/stale revisions, competing writers, scope denial and audit rollback. Two domain tests cover published exact document sets and receipt mismatches. Five new browser scenarios cover uncertain retry, same-version hash change/unpublished bundle, invalid actor/conflict, late account response, and asset revision/replacement plus saved-refresh failure.

- [Validation/source hashes](evidence/studio-assent-20260921/validation.json)
- [Browser outcomes](evidence/studio-assent-20260921/ui.json)
- [Reproduced losing-writer defect](evidence/studio-assent-20260921/rights-concurrency-before.txt)
- [Corrected transaction results](evidence/studio-assent-20260921/rights-transactions-after.txt)
- [Fresh live read-only receipt](evidence/studio-assent-20260921/hosted-read-only.json)

Browser fixtures mount actual component code; the proposed creator receipt response is synthetic, not a registered API or durable storage. SQL tests execute the actual rights handler over migrated in-memory SQLite with controlled access principals; they do not certify hosted D1/Clerk. Existing role and media tests were rerun in the full suite. No local fixture is represented as a real-account acceptance record.

Reproduce:

```sh
mkdir -p .sites-runtime/assent-check
TMPDIR="$PWD/.sites-runtime/assent-check" node scripts/cloud-verify.mjs
node --test tests/studio-asset-rights.integration.test.mjs tests/studio-creator-assent.test.mjs
TNGO_STUDIOS_EVIDENCE_DIR=docs/testing/evidence/studio-assent-20260921 TMPDIR="$PWD/.sites-runtime/assent-check" TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/verify-studios-ui.mjs
```

This run reused the installed TNGO Playwright module `/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs`. No dependency changes were made.

## Actual hosted result and exact remaining gaps

21September11:58:46UTC: existing Site metadata active/v86; installed health SHA `88c26db4762bfdd741170b1f419da8effa1dd3351975d5aa358e3a591e2c6838` matches the shipped correction. Dedicated-token read-only health GET reports recent heartbeat, all five processing/stalled/failed/uncertain/attention counts0, healthy=true. Signed-out Studio and Channel Studio return307; session API401; all private,no-store. No recovery POST, OAuth state creation or provider mutation occurred.

Still required before claiming signed-in Studio readiness:

1. Central agrees/persists the shared receipt contract and exact archived policy delivery, finalizes current published hashes/date and mounts the prepared flow. Verify lost-response exact replay, changed-bundle race and wrong actor/entity against actual D1 in the integrated candidate. Existing old receipt replay must not satisfy new current requirements.
2. Actual owner, scoped administrator/member and outsider sessions: creator authority/entity receipt, denied other-channel assent, asset rights save/reload, competing revision rejection, logout/account switch and private-data isolation. No session was supplied or impersonated; no tester account/enrolment/role was created.
3. Owner nominates an existing approved manufacturer original/private asset where possible. Record exact IDs and rights declaration; privately play the eligible version in the member session, verify wrong-channel denial and publication remaining unchanged. A genuinely private test asset's absence from public listings must be checked; an already-public approved original cannot prove that negative case. No completed import or archived original needs re-uploading for this checkpoint.
4. Central-authorized real OAuth success/denial/cookie/session/replay receipt remains open. It cannot be replaced by local adapter tests or connected screenshots. Do not disconnect the completed Drive connection or run transfers to obtain it.
5. Initial rights-report support uses the agreed role addresses and existing owner review, not an invented mandatory portal. Operational receipt should record report reference, affected media/asset/declaration version, claimed restriction/evidence, assigned role inbox and review outcome; keep evidence private and use independent publication controls. Actual inbox delivery/handling has not been tested or claimed here. No employee names or outbound messages were requested.

Scope verdict: **GO for Central review of the local rights fixes and prepared assent adapter; NO-GO for claiming durable creator agreement acceptance or completed real-account/private-media pilot acceptance.** Existing originals, marketing exclusions, Drive read-only scopes, Strategy/Grayboe exclusions, archives, private defaults, scoped permissions and independent publication approval are preserved. No deployment, policy publication, import restart, new broadcast or payout.
