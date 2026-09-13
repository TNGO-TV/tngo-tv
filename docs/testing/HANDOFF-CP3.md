# CP3 handoff — Academy checked locally; hosted gates remain

## Completed

- Began from clean `d434746`; confirmed the existing Site is still version 74.
- Fixed a P1 editorial lifecycle failure: approval, requested changes and publication now write audit records to the instructor workspace, matching submission and satisfying the existing database guard. Platform Academy subjects cannot have those Studio workspaces.
- Fixed asynchronous error handling in editorial review and progress replay. Repeated publication, missing paid commerce and conflicting event payloads now return controlled responses.
- Added free/paid actual-handler creation → resource/curriculum edits → submission → requested changes → resubmission → approval → explicit release tests. Added delayed/failed/expired/wrong-amount payment and progress replay/stale/decrease/completion cases.
- Reconciled existing cover/media/moderation/paywall/Stripe coverage with the acceptance plan. Saved `CP3-ACADEMY.md`, `evidence/CP3-validation.json` and updated the covered API rows/register.

## Verification and state

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and **all 45 test files**. Focused direct runs passed two lifecycle and five paywall cases. Lint: 68 existing warnings, zero errors. Existing punycode/large-chunk warnings remain. The initial verifier caught a forbidden test variable name; it was corrected before the successful full run.

Node 22.22.1 and existing Linux dependencies reused; lockfile and hosting identity unchanged. Integration cases each use fresh, fully migrated in-memory SQLite and a transactional D1 adapter. Real handlers and SQL execute; auth/provider boundaries are mocked. Existing preview state was not changed. No production content, provider transactions, account grants, migrations, configuration or release changes occurred. Live remains version 74; CP2 and CP3 source changes await CP6 release verification.

The commit containing this handoff checkpoints CP3; no recursive self-hash is embedded. Source is validated locally, not accepted as a complete hosted browser/provider journey.

## Remaining gates

Carry CP1-01 through CP1-04 unchanged. Carry CP3-01 through CP3-05 from `CP3-ACADEMY.md`: approved real course/material and named roles; real Stripe test checkout/cancel/webhook/refund/dispute; protected desktop/mobile video and progress UAT; exact cross-session timecode resume limitation; and release verification of these fixes. Issued video tokens can remain valid for two hours even after access revocation; new token requests are denied. Percent progress is durable, while video retry position is component-local. Automated content approval remains unconnected and manual review mandatory.

## Additional work authorized in this task

The owner explicitly requested that this task continue after CP3 for research on `https://www.akta.tech/`. CP3 was committed as `80e3f2c`. Research is complete and saved separately as `docs/research/AKTA-FIT-20260913.md`: conditional future broadcast fit, with content-policy clarification, commercial terms and integration evidence required before a pilot. This authorizes research, not vendor contact, procurement, integration, media transfer or a deployment. CP4 does not start in this task.

## Exact next development task

Continue CP4 from `docs/testing/HANDOFF-CP3.md`. Complete only Studio and remaining product workflows using the readiness plan: homepage, brands, instructors, partners, enquiries, permissions, account/device/TV and broadcast. Preserve CP1/CP3 gates, official/editorial separation and private defaults. Use isolated migrated fixtures for writes, clearly distinguish provider/human acceptance, validate fixes, save `HANDOFF-CP4.md`, update the register, commit and stop. Akta research is advisory and does not authorize architecture changes.
