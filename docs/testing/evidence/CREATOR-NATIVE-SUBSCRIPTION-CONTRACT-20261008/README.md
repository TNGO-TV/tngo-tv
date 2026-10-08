# Creator native recurring subscription observation — 8 October 2026

## Implemented

An additive server-only observer reads a mapped Odoo recurring sale order for an already committed Stripe-test Creator subscription. It fixes org_tngo/company 1/website 1, USD 100 per month, the account partner, service product, price list and recurring plan. It validates native amount/tax/quantity and token absence, reads native records twice, and checks an immutable mapping snapshot. It observes existing plan closure policy without selecting or changing that policy.

The current provider source requires paired audit/outbox evidence with the stored SHA-256. Native observation receipts are paired atomically in the existing audit/outbox tables, with current version/provider binding and exact provider receipt comparison inside the transaction. Lost save acknowledgements replay the paired receipt. No schema change is required. The inactive outbox topic cannot grant membership, learning access, publication or billing authority.

Entry points: `createCommittedCreatorRecurringSource`, `createNativeCreatorSubscriptionReader`, `createCreatorNativeSubscriptionTransport`, and `observeNativeCreatorSubscription`. The reader requires a protected mapping provider supplied by the integration caller. This increment does not include an HTTP route, a mapping provisioning workflow, an enabled consumer or a native action.

## Evidence and limits

The four `*-doc.json` artifacts are selected actual native metadata obtained through bounded authenticated GET /doc-bearer metadata requests, with source-document hashes and observation times. They contain no API key, business records or company 3 reads. Native metadata confirms recurring order, plan, product and line fields; notably the sale-order-line tax field is `tax_ids`.

`tests/creator-native-subscription.test.mjs` uses real local SQLite application transactions and the closed JSON2 transport with synthetic native records. Its native records are NOT evidence of successful Odoo Enterprise lifecycle execution. The tests cover source receipt authority, foreign mappings, changed native values, in-place mapping changes, lost commit acknowledgement, rollback on missing outbox, and provider/source mutation before the transaction.

Task 10 remains OPEN for actual native recurring subscription creation, renewal and cancellation. Existing paid invoices carrying a subscription identifier are not proof of a native recurring order. An Enterprise sale_subscription execution runtime/source was not found in the inspected TNGo test assets; the Community Odoo settlement runtime cannot establish those Enterprise lifecycle results. No live tenant actions or new access/credentials were used to replace that missing evidence.

## Status

Implemented and locally tested on the VPS. Integration status is reported separately by Command. Not deployed. Stripe remains test-only; no native recurring action, real charge, production migration, DNS or access change was performed. Existing backups and failed test evidence remain preserved.

## Verification results

23 targeted tests pass, none skipped. Type-check and production build pass. Lint has 0 errors and 66 warnings. The canonical run has 1,693 tests: 1,662 pass, 23 skip, 8 fail. All eight failures require a contiguous migration chain in three existing migration suites; this lane lacks other lanes migrations starting at 0050. This is not a full canonical pass. Command must run the integrated migration chain. Exact logs and counts are preserved beside this document.
