# CP4 handoff — Studio checked locally; hosted gates remain

## Completed

- Began at clean `b32165f`; read-only Sites inspection confirmed existing TNGO project/domain and version 74.
- Fixed P1 enquiry status/audit inconsistency: transactional version-guarded write, rollback on either failure, controlled 503 and safe retry; losing concurrent update creates no false audit.
- Added seven actual-handler integration cases covering enquiries, partner placement, TV/device lifecycle, owner denial and instructor approval. Each uses a fresh fully migrated in-memory SQLite fixture with transactional D1 and foreign keys; owner identity is substituted.
- Reconciled existing homepage, brands/invitations/roles, channel artwork/rights, account, media and broadcast coverage. Saved `CP4-STUDIO.md`, `evidence/CP4-validation.json` and route coverage updates with explicit evidence levels.
- Akta is off the shortlist per the owner. Historical research does not authorize a pilot or integration.

## Verification and state

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and **all 46 test files**. Direct execution of the new file passed **seven cases**. Lint has 68 existing warnings and zero errors; existing punycode/large-chunk warnings remain. Fixture setup errors encountered while adding instructor coverage were corrected to comply with existing owner and workspace-version guards.

Node 22.22.1; existing Linux dependencies reused. Lockfile, hosting identity, DB/BUCKET bindings, migrations and production data unchanged. No external messages, provider transactions, grants, broadcast, media publication or deployment occurred. Live remains **version 74**. CP2–CP4 source changes await applicable CP6 release approval and hosted verification.

The commit containing this handoff checkpoints CP4 and leaves a clean working tree. No recursive self-hash is embedded. This is local validation, not complete signed-in browser/provider acceptance.

## Remaining gates

Carry CP1-01 through CP1-04, CP3-01 through CP3-05 and CP2 release verification unchanged. CP4-01 through CP4-04 in `CP4-STUDIO.md` cover real named-role Studio UAT, device/TV scope and hardware acceptance, real broadcast/provider rehearsal, and release verification. **Device approval currently requires a platform owner**; do not advertise general learner self-activation as verified. Brand distribution plans remain non-dispatching; an enquiry “forwarded” status does not prove email delivery. No fixtures may be published as real content.

## Exact next task

Continue CP5 from `docs/testing/HANDOFF-CP4.md`. Complete only infrastructure and recovery: reconcile existing TNGO media/storage/scheduler state, perform isolated restore rehearsal, record monitoring/recovery evidence and bounded performance observations. Preserve all open CP1/CP3/CP4 gates and production boundaries. Do not change domain recovery, access, billing or live infrastructure as a side effect. Save `HANDOFF-CP5.md`, update the checkpoint register, commit and stop. CP6 remains the final regression/release and tester handoff checkpoint.
