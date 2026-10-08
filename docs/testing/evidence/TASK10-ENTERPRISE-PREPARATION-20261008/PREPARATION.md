# Task 10 Enterprise lifecycle preparation

Preparation only. No native database was accessed, created or assumed to exist. No credentials, jobs, payments, email or runtime settings were activated, and no production target was changed. Task 12 completed-refund source and evidence remain preserved. Templates owns booking preparation.

The parent reports owner approval for a temporary neutralized Odoo Online test copy only if it adds no charge, with disclosure that customer/business records are copied inside the same Odoo account. A separate operator owns that account action. Exact database identity, neutralization and permitted access scope have not yet been supplied. This document does not expand that authorization or request it again.


Current parent update supersedes the earlier cost-confirmation pause: the owner approved a standard test copy while rejecting displayed charges or subscriptions. The parent-owned creation task is running; this is not proof that the copy exists or is neutralized. Exact copy identity, neutralization and permitted access scope remain unverified. Preparation remains source-only; do not duplicate creation, create keys, repoint production or activate integrations. Command owns the corrected canonical verification run through a full pass or substantive failure, including routine fixes; no competing test, build, browser or D1 acceptance run is authorized during that batch.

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
