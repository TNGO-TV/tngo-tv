# Task 10 Enterprise lifecycle preparation

Preparation only. This lane has not accessed or created a native database; the parent has now verified the copy exists. No credentials, jobs, payments, email or runtime settings were activated, and no production target was changed. Task 12 completed-refund source and evidence remain preserved. Templates owns booking preparation.

The parent verified the CREATED test copy at `https://tngo-tv-qa-20261008.odoo.com/odoo`, version20.0+e, manager label Free, with Appointments and Subscriptions visible. The live neutralization banner was verified and creation disabled external integrations, email and scheduled actions. This is environment existence evidence, not lifecycle execution evidence. A missing Enterprise licence is no longer the blocker.

The parent-owned account/browser task is checking activation and auditing neutralization. At the parent's observation the pending activation banner said the copy expires in 3 hours; do not assume a 15-day lifetime or calculate a new expiry from this document. Execution still waits for the parent to confirm the neutralization audit and that existing authorized access suffices. Do not duplicate activation/audit, create keys/users/access grants, transfer production registration, repoint production or use copied customer/business records. Only separate synthetic records are in scope.

The target-specific procedure and exact connection requirements are in `TARGET-STEPS.md`. Command owns the shared heavy verification schedule. This lane has run no native/browser access or test execution for Task 10.

## Current implementation and gaps

| Area | Existing source behavior | Remaining proof |
| --- | --- | --- |
| Application recurring billing | Fixed USD100/month, account-bound test Stripe checkout and observed invoice/renewal/cancellation records; synthetic tests cover replay, lost replies, failed invoices, stale events and cumulative refunds. | Configured customer acceptance and exact provider/native authority relationship. Synthetic provider responses do not prove Enterprise execution. |
| Enterprise mapping | Approved native IDs and revisions bound to the committed application subscription and current owner/customer identity. | Verify those identities in the exact neutralized copy, using synthetic records only. |
| Enterprise reader | Closed read-only model/field/context set, fixed company1/site1, USD100/month line, no payment token, repeated reads and mapping validation. Reports draft_only or requires_lifecycle_reconciliation. | Verify actual Enterprise field semantics and real create/renew/cancel before/action/after evidence; model availability or state names are insufficient. |
| Enterprise transport/runtime | Read-only JSON2 transport is fixed to https://tngo-tv.odoo.com; runtime injects credentials and checks request identity. No native create/renew/cancel adapter or public activation exists. | A separately reviewed composition for the verified copy; do not repoint production or introduce an arbitrary browser-selected origin. No key is to be created by this preparation. |
| Evidence persistence | Committed provider source, mapping and native observations are bound to paired audit/outbox receipts. | Full authorized copy roundtrip and lifecycle evidence, independent of metadata or synthetic observations. |

## Scenario matrix

The machine-readable matrix in `scenarios.json` contains 14 cases: verified environment/scope, genuine Enterprise contract, create, create replay, first invoice, renewal, renewal replay, period-bound cancellation, cancellation recovery, configured observation, isolation, atomic receipts, customer UI and evidence closeout. Every case is marked unexecuted or existing synthetic coverage not rerun. Exact native action names are intentionally not guessed.

Before lifecycle execution, establish one billing authority: the existing Stripe subscription and an Enterprise recurring order must not independently collect the same USD100. Verify actual plan closing policy, proration/period boundaries and tax treatment. Existing code rejects taxes and payment tokens; do not weaken these checks merely to fit an unverified native record. Creating a copy does not authorize activating its copied mail, payment, automation or external integrations.

Use only new synthetic customer/product/order/invoice fixtures within the supplied scope. Evidence should identify those fixtures and redact copied customer/business information. Do not export bulk copied records. Native IDs, exact request/source hashes, before/after state, invoice periods and amounts, approved mapping revision, paired receipt identities and action outcomes belong in the eventual execution record. Separate native read metadata, actual native action execution, synthetic provider proof, browser acceptance and deployment status.

## Verification performed for this preparation

Read the listed source and test files and hashed their exact contents. Serialized and re-read the scenario JSON, checked 14 unique scenario IDs and verified referenced source paths exist. No test suite, build, browser, native action, provider call or environment operation was run. Follow Command's reserved heavy-batch scheduling.
