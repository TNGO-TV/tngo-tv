# Task 13 advertising accounting implementation — 8 October 2026

This candidate adds accounting linkage to the existing reviewed Partner Messages workflow. It does not replace the approved design, activate a provider, create an Odoo sale/invoice, send a message, move money, publish advertising, or grant publication authority. Source is based on commerce lane ceec4dc; root integrates the additive source and reserved migration 0060.

## Implemented and verified

- Current verified owner selects an existing explicitly reviewed message revision and an active verified sponsor workspace administrator. The server derives an exact content hash/reference and binds it to server-owned company 1 / website 1 / account / channel / native partner / product / currency / Stripe-customer mapping.
- Native order, line, invoice, invoice line, credit note, transaction, provider and currency reads have a closed model/field/domain/tenant contract. Searches request a 101st sentinel and reject incomplete evidence. Double reads detect changes; no generic create/write or arbitrary native model/ID route is exposed.
- The immutable contract retains the exact normalized reviewed content/version/hash. Audited observations reconcile collected/refunded/disputed state against Odoo and independently read test-mode Stripe PaymentIntent/Charge objects. Integer minor-unit allocation reuses the 18% gross policy. Currency comes from the exact native order and verified two-decimal currency; no fiscal configuration or tariff is inferred.
- Odoo refund transactions are strictly negative; paid credit-note totals and Stripe Charge refunded totals are positive. Amounts must agree. Paid/returned funds cannot regress. Disputes hold settlement; clearing/reopening a dispute appends a new sequence even if a provider snapshot recurs. Duplicate current snapshots and lost committed acknowledgements remain idempotent.
- Every state change rechecks current owner membership in write SQL, retains audit plus inactive outbox receipt atomically, and rejects a missing receipt. Creative withdrawal/edit does not delete financial history or restore publication.
- /studio/partners/accounting provides owner reference preparation/link/reconciliation controls. /account/advertising is an exact verified-account read-only view. The actual component uses existing styling and clears protected stale state on errors/revocation; explicit refresh recovers.

## Evidence

- Focused migrated-SQLite/native-transport tests: 52 passed, 0 failed. See advertising-tests.log.
- Actual component + actual HTTP/service/native transport + migrated SQLite browser journeys: 10 passed across 390px and 1440px; see results.json, screenshots and advertising-browser.log.
- Type-check, focused lint and VPS production build pass; retained logs distinguish these from the root's combined suite.
- Browser ingress uses clearly synthetic verified identities, reviewed source, Odoo records and Stripe transport. External browser traffic is blocked. This is source/fixture acceptance, not a native test payment or deployed-provider claim.
- Native metadata was read through the existing protected VPS client. native-field-audit.json confirms exact required fields. native-provider-state-fields.json confirms current payment.provider has active/code and no state. native-provider-account-metadata.json records the inspected account-related schema only. No credentials/configuration values were exported.
- The current code selection returned by native fields_get includes none/custom, not Stripe; no installed/configured native Stripe capability is claimed. active/code select a native provider, never prove test mode. Test proof is independent livemode=false on exact Stripe objects for collected funds.
- Official source confirms the native refund sign: https://github.com/odoo/odoo/blob/19.0/addons/payment_stripe/models/payment_transaction.py#L199-L211 and https://github.com/odoo/odoo/blob/master/addons/payment_stripe/models/payment_transaction.py#L205-L219. These are source contract evidence; no live refund was created.

## Integration

Apply drizzle/0060_advertising_accounting.sql and append schema-0060-appendix.txt to the root-owned db/schema.ts; root owns the central migration journal. No lane copy of the shared schema/journal is included. Immutable/monotonic triggers remain in SQL.

Root can add navigation to /studio/partners/accounting and /account/advertising. Shared navigation was intentionally left to its integration owner.

The shipped Worker route constructs the service with its existing first-primary D1 session and no native reader. It can show saved evidence and prepare a reviewed order reference; link/reconcile stays unavailable. The actual closed native backend composition is createTngoAdvertisingAccountingBackend in lib/server/advertising-accounting-backend.ts. It accepts the existing protected getOdooApiKey callback, a server-owned sponsorMappings.get(account,channel) resolver, and optionally the existing native/Stripe transports; it returns actual HTTP/service methods. Connect that backend through the existing protected runtime before claiming native execution. No browser flag can inject a mapping or reader. The default Stripe reader reuses the existing test-key/path-limited Creator reader.

No new credentials or native configuration were created. The current Odoo Stripe extension/configuration mismatch must be resolved through the approved integration before a real native test transaction is possible. Mixed-item orders, partial captures, non-two-decimal currencies and multiple active payments/invoices are rejected explicitly; they are not silently approximated.

## Original Task 13 criteria, verbatim

1. “Reusable approved Flares/ad placements with actual draft/edit/rights/review/release/withdraw lifecycle and bounded placements.”
   Existing Flares/campaign controls remain root-owned. This candidate adds immutable exact-reviewed financial linkage; it does not independently close all lifecycle acceptance.
2. “Only explicit reviewed campaign/media revisions can display or dispatch; sponsor disclosures and tenant permissions preserved.”
   Existing publication authority remains authoritative. A link requires exact current review proof at preparation and commit, while financial reconciliation never publishes or dispatches.
3. “Verify customer/brand/editor/owner views, payment/accounting linkage where applicable and rejection/recovery; no automatic external sends.”
   New owner/sponsor accounting views, exact account isolation, native order/invoice linkage, refund/dispute/retry/revocation recovery are source/fixture verified. Full Task 13 acceptance remains root's combined criterion reconciliation; no deployed/native execution is claimed.

The discrepancy found during final review was corrected before checkpoint: using any historical source hash as a retry left resolved disputes held. Only the latest observation hash now constitutes a retry; repeated older snapshots receive a new immutable sequence. The regression covers clear, replay and reopen with unchanged native timestamps.

Saved text logs normalize trailing display whitespace only; original runtime logs remain under .sites-runtime.
