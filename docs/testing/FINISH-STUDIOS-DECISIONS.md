# Studios product and contract register — 14 September 2026

This is an implementation inventory and a finite decision package for Central. It does not certify full-platform completion. Baseline v81/49b8452 includes SO20, Public CP6-V and Academy AA18. All 22 former mixed routes now have named-function ownership in FINISH-STUDIOS-BOUNDARIES.csv; all 78 inherited routes remain visible in FINISH-STUDIOS-ROUTES.csv. An acceptance label does not mean the route has passed every workflow.

## Demonstrated defects addressed

| Defect | Change | Evidence |
| --- | --- | --- |
| Saved homepage reload retained publication confirmations | Clear both confirmations after successful reload and request review of the saved edition | Actual component + actual SQLite-backed homepage handler |
| Initial enquiry failure had no in-place recovery | Refresh enquiries control; latest-request guard; conflict reload before retry | Actual component and persisted enquiry status |
| Successful partner save followed by GET failure retained stale editor revision | Accept saved ID/version before refresh; distinguish saved change from list failure; Refresh messages | Browser draft creation, failed refresh, version 2 edit and reload; one created fixture record |
| Hidden artwork counted as required-ready | Count approved only; add refresh control | Actual component, fixture transport; actual review PATCH transaction tests separately |
| Workspace JSON null caused an unhandled access error | Reject non-object JSON with 400 | Actual POST and migrated SQL; valid private creation, duplicate409, rollback, owner/tenant denial |
| Stalled recovery jobs could coexist with healthy=true | Existing health summary now treats stalled>0 as unhealthy | Existing health test expanded; no new threshold or timer cadence |

## Policy-defined work and remaining product work

| Area | Implemented and checked | Missing product / exact decision | Owner and completion condition |
| --- | --- | --- | --- |
| Non-Academy manual media review | Existing draft/approved editorial revisions remain immutable, audited and separate from release; new real-handler tests cover revision replacement and rollback | This is curation, not a general complaint investigation or content-classification verdict | Studios; retain exact media/editorial/release revisions in any new moderation adapter |
| Academy moderation | Existing quarantine, bounded technical screening, manual full-video review and immutable decisions; inherited integrated tests | Content-classification provider, lawful data handling and budget remain unapproved | Academy-specific adapter; Studios reusable provider interface only after contract approval |
| User reporting and review queue | No general report/case table or endpoint exists. Public concerns contact remains existing hello@tngotv.com; no message sent | Approve authenticated vs anonymous intake, actual staffed recipient, subjects/evidence limits, privacy/retention rules, reviewer roles and permissible actions. Existing Legal drafts explicitly call complaints processes/contacts work for approval | Central + Legal decide; Studios builds durable report/case/audit API; Public builds entry UI; Academy owns verified identity policy |
| Appeals | No appeal submission/status/reviewer product exists | Decide eligible decisions, who can appeal, independent reviewer authority, time window (if any), evidence visibility, notifications and version on which a reversal takes effect. No invented deadlines or automatic removal | Central + Legal; then Studios version-bound case/appeal transitions with atomic audit, replay and tenant tests |
| Creator ledger and shares | No creator allocation ledger, payout batches or reconciliation code exists; no invented earnings exposed | Approve beneficial payee mapping, effective-dated share rule, gross/net basis, fee/tax treatment, supported currency, refund/dispute allocations and negative balance handling | Studios implementation after accounting contract; Academy retains payment authority |
| Refunds | Academy Stripe test webhook already handles successful full refunds and entitlement revocation, deduplication and audited outcomes; partial refunds are recorded as ignored by current policy | This is not a creator adjustment ledger. Academy must expose a committed event contract, including corrected/partial refund and dispute states, before Studios consumes it | Central coordinates Academy producer + Studios consumer; no edits to Academy checkout/webhook |
| Payouts | No payout onboarding, provider adapter or actual payments | Choose provider, payee eligibility/KYC responsibility, holds, minimums, currency, schedule, reconciliation and test credentials. Proposed $10 creator fee is not agreed | Studios; provider sandbox acceptance first; separate live money authorization |
| Broadcast/destinations | Existing scoped secrets, provider capability checks, exact plan approval/final confirmation, dispatch gating and audited lifecycle; actual broadcast-routes suite retained | Hosted destination identity/rights, ingest start/stop, callback and provider-failure acceptance remain. Existing local tests use provider/secret substitutes | Studios + owner; no activation, dispatch or new rights assumption in this package |

Policy sources: docs/legal-product-corrections-20260909.md, docs/legal-task-integration-handoff.md, docs/moderation-upload-controls.md, docs/creator-commercial-controls.md and completion-plan package 11. General reporting/appeals and creator economics remain full-platform engineering, not acceptance-only work. Creating a case policy or a commission calculation from these omissions would not fulfil the assignment's agreed-contract requirement.

## Concrete interface requests to Central

1. **Reporting/appeals decision packet:** return the intake/reviewer/action/retention decisions above. Proposed implementation boundary: private organization-scoped cases; immutable evidence references; decision bound to subject ID plus media/editorial/release version; append-only actor/time/reason audit; optimistic concurrency409; appeal references the exact decision, never overwrites it. Request contract approval before exposing this API. No migration is proposed in this finish change.
2. **Accounting event contract:** Academy remains sole source of committed payment/refund/dispute facts. Agree stable event ID, organization/order/payee attribution, event kind, currency and integer minor units, provider object reference, occurred/committed time, original-event reference and event revision. Studios consumer must deduplicate event IDs, reject inconsistent replay, retain reversals as new entries and reconcile totals without invoking checkout or refunds. Agree allocations before adding ledger schema; do not infer shares from course price.
3. **Shared media-review adapter:** GET /api/studio/media-review?originals=1 currently imports consumeAcademyLimit and academyStudioError for a reusable inventory action. Function ownership is Studios; extracting reusable limiter/error names is a Central shared-helper integration decision, not a reason to change Academy's authorization here.
4. **Channel workspace UI:** POST /api/studio/channel-workspaces now returns400 for null/array/scalar JSON (existing error envelope). Successful201 contract remains unchanged. Academy's BrandAccessAdminPage/createWorkspace owns the actual creation form and access assignments; preserve this error recovery when integrating. No public homepage/enquiry document change.

No outbound task messaging tool is available in this task. These requests are delivered as this reviewable local handoff; they have not been represented as acknowledged by Central.

## Invited testing vs full platform

Invited-testing gates: Central's real owner OAuth/session acceptance; owner plus scoped editor/viewer and wrong-channel browser sessions; one approved small private upload through encode/review/preview and cancellation/resume; confirmed tester support/report recipient and operational lead; stale/failed monitor response and recoverability owner; explicit scope agreement for any unimplemented feature. A local fixture or completed-import screenshot does not close these gates.

Full-platform gaps: end-user reporting and appeals, approved classifier integration if required, creator accounting/refund allocations/payout onboarding and reconciliation, authorized live distribution, off-host backup/restore service and alert delivery. Core invited testing cannot silently turn these into completed features.
