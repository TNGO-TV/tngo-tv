# Central policy integration checkpoint — 21 September 2026

**Local integrated candidate complete; no production deployment.** Existing Site is active/public/v86, freshly read through native Site metadata before edits. The policy/receipt system is not activated. This checkpoint ends after its commit; next is shared durable receipt persistence.

## Source and integration

Workspace: `/srv/ammosync/workspaces/tngo-central-so4`. Branch: `codex/central-policy-integration-20260921`. Started clean at `2d1ed1a`; existing policy branch/history preserved. Commit containing this handoff is the checkpoint tip (`git log -1`); all intended source/evidence is committed and the final status is checked clean.

Owner commits were cherry-picked without source conflicts:

| Owner source | Integrated commit | Scope |
| --- | --- | --- |
| AA f1b1070 | e0ff146 | Prepared account review, contract and evidence |
| Studio ed230dd | 468a77a | Actual rights concurrency/exact-asset fixes; prepared creator review |
| Studio b0780ed | 5f8d7e5 | Corrected passing Studio evidence |
| Public e16e570 | 884e31a | Hosted v86 findings and reproducible public evidence |

No owner checkout changed. No reset/force-push, dependency/lockfile change, hosting identity/binding change, schema/migration, production data write or import. Existing dependencies reused under Node22.22.1. All source remains TNGO-specific.

## Central changes

- Native age modal provides initial heading focus, inert background, Tab/Shift+Tab containment and useful site-header focus after entry. Escape cannot confirm age. Session-only choice and storage-denied memory fallback remain. Pre-entry terms/privacy/community/index links lead to readable legal pages with home return. Replaced the misleading generic agreement assertion with explicit age-session wording. Native dialog behavior follows browser modal semantics; no policy receipt is created.
- Narrow/enlarged entry labels wrap; grid/content can shrink and scroll vertically without horizontal clipping. Built mobile screenshot visually inspected.
- Preserved all original Legal Markdown in immutable review archive `app/legal/revisions/review-20260914-v1.json`; manifest verifies every hash. Exact version/hash query selectors return the matching revision only. Incomplete/repeated/unknown/mismatched selectors return404. Review pages identify themselves as not effective; active published release remains null. September14 dates are preserved as historical review copy, not activated/backdated.
- Approved the shared **engineering** contract in `CENTRAL-POLICY-CONTRACT-V1.md`. Canonical types are consumed by both prepared adapters; account now requires published presentation and matching template receipt. Legal-required account document set/wording and operational release conditions are not silently approved by this decision.
- Studio's actual per-asset transaction fixes are integrated. Account/creator review components remain unmounted: no endpoints, durable receipt tables or enforcement exist yet.

## Evidence

All fresh combined evidence is in `evidence/central-policy-20260921/` with provenance/source hashes in `validation.json`.

- Required `node scripts/cloud-verify.mjs`: identity, types, lint, production build and **452/452 tests across62 test files**;68 pre-existing lint warnings, zero errors. Initial lint required framework Links; initial suite found a legacy source assertion expecting role=dialog rather than native dialog. Corrected, then complete verifier passed.
- Built local entry/revision harness: **18/18 scenarios** at390/1280px. Includes forward/reverse focus, inert background, Escape, policy review/home return without assent, doubled computed fonts/line heights, horizontal fit, session persistence and unavailable storage. All five exact policy routes200; six malformed/mismatched selector requests404. No external providers used; local Worker simulated bindings.
- Original full-text legal harness: **11/11 scenarios**, all five exact documents/hashes at390/1280px, existing enlargement checks, links, index keyboard entry and missing-route404.
- Integrated account harness: **36/36 browser observations**, synthetic identities and save responses, including unpublished/missing-template and wrong-template rejection. Studio harness: **19/19 scenarios**, actual client components with local migrated SQLite and controlled principals; creator receipt responses synthetic.
- The stored Public/Academy/Studio source evidence retains its original provenance; these counts are fresh combined runs, not real-account acceptance.

Reproduce from Central root:

```sh
mkdir -p .sites-runtime/central-policy
TMPDIR="$PWD/.sites-runtime/central-policy" node scripts/cloud-verify.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/central-policy-built.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/legal-built.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/account-policy.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs TNGO_STUDIOS_EVIDENCE_DIR=.sites-runtime/central-policy/studio node scripts/verify-studios-ui.mjs
```

Run the two built harnesses sequentially (same local port). No browser preview forwarding is available from this remote host; local headless acceptance is not a user-visible/physical preview. Do not run hosted scripts expecting these changes at v86.

## Remaining release gates and exact next work

1. Central implements shared storage and atomic current-bundle/presentation/idempotency service under the approved contract, with migrated-SQL/real-handler tests for concurrent races, stale bundles, exact replay and account/scope denial. Next migration number is assigned only after inspecting current journal; owners must not create competing schemas.
2. Academy and Studio connect the prepared adapters and scoped routes to that concrete service and current-status enforcement. Keep sign-out/support/policy/privacy access open. Candidate hashes stay inactive until release.
3. Legal/operations resolves required account actions/templates and actual mailbox, privacy/provider/retention/deletion and reporting facts. Shared role inboxes need no public staff names. Rendering is not operational proof.
4. Create a new release-date revision, retain the September14 review archive, update unqualified display and published pointer together, and extend archive registration. When multiple releases exist, ensure incorporated archived policy cross-links resolve within their original bundle; current source cross-links remain unqualified. Validate final bytes/hashes and combined release before deployment.
5. Actual account holders perform their own affirmative choices in the authorized environment. Prove receipts survive reload, correct scoped owner/member/outsider access, private-media isolation and learner progress. Local fixture checks do not close real Clerk/D1/provider gates. Physical Safari/mobile/TV, real200% browser zoom and screen-reader announcement remain open; computed doubling is only the recorded reproduction.

Preserve test-only Stripe,35 original videos/marketing exclusions, private defaults, independent publication, completed Drive imports, OAuth boundaries and verified backups. No immediate playback token revocation or full disaster recovery claim.

**Next-run prompts:** `NEXT-RUN-PROMPTS-CENTRAL-POLICY.md`. Start Central persistence next; Public and Legal have independent review work. Academy/Studio mounting depends on the concrete shared service. App/native work stays separate.
