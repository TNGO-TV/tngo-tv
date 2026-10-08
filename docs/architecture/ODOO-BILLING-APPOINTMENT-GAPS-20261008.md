# Odoo billing linkage and Appointment foundations — 8 October 2026

This records the implementation boundary after Creator subscription dd636d0835e43b346727d958f8fc24f77b797598 and its isolated browser acceptance. It preserves the original Tasks 5, 10, 11 and 12; it does not mark them complete.

## Verified installed infrastructure

The parent integration's read-only native Odoo 20.0 audit found 80 application modules, 36 installed. Appointments, Accounting/Invoicing, Sales, Subscriptions, Contacts, eCommerce, Inventory and eLearning are installed. Audit artifact: docs/testing/evidence/NEXT15-20261008/odoo-app-inventory.json in the integration checkout, committed as 741e654; SHA256 9d712640d7be8acd5567d2d8f9b7285bb69b523993557c6a843a9ff6266d5715.

TNGo Media is company 1, website 1; the observed company fiscal country/currency remain South Africa/ZAR. The existing US/USD company instruction concerned Shot Bonus. Creator's USD100 commercial contract must not silently alter TNGo's company fiscal configuration or manufacture an exchange rate. Existing secure Odoo access worked; there is no request for another key or app reinstallation.

## Native Odoo invoice linkage remains incomplete

At the 78559f6 discovery checkpoint, the account page showed locally persisted Stripe-test subscription observations. creator_subscription_invoices is an invoice observation ledger; it is not a native Odoo account.move record. Its odooPosting value is not_requested. customer-billing.ts still reports native invoices as not_connected. The inactive outbox topic tngo.odoo.creator.billing.inactive creates paired immutable financial evidence, not a running remote consumer.

Existing reusable implementation:

| Existing source | What it proves | What it does not prove |
| --- | --- | --- |
| lib/server/creator-subscriptions.ts and creator-subscription-evidence.ts | Exact verified subject, fixed Creator price/recurrence, current provider subscription/invoice/payment/charge evidence, deterministic cumulative refunds, cancellation idempotency, paired receipts | Odoo partner ownership, tax mapping, native invoice creation, posting, settlement or reconciliation |
| lib/server/commerce-accounting.ts and lib/domain/commerce-policy.ts | Universal 18% gross allocation in integer minor units, conservative settlement holds and deterministic refund reversals | A new booking/merchandise/ad transaction or a native accounting journal entry |
| lib/server/odoo-academy-order-source.ts | Committed native course payment evidence with source hash/version and account subject | Creator subscription or booking invoice transport |
| lib/server/odoo-order-projection.ts | Strict company 1/site 1/account/product/partner mapping and R2 compare-and-swap preparation, unknown-outcome reconciliation and draft-only sale.order plan | Executed Odoo RPC, accounting invoice creation/posting; its invoiceStatus observation is not a customer invoice document |
| lib/server/odoo-business.ts | Composes existing source/catalog/projection interfaces | Tenant transport; it explicitly returns tenantTransport: not_configured |
| lib/server/odoo-bridge-auth.ts and internal Odoo routes | Dedicated machine credential, bounded payloads, fixed tenant/company/site and snapshot provenance | Permission to accept browser-supplied Odoo partner IDs or email-only account matching |

Original native customer billing completion map (the observation/read-back increment below addresses part of steps 3, 4 and 6; live execution remains incomplete):

1. Persist and verify an exact account-subject-to-native-partner mapping scoped to TNGo company 1. A matching email, Stripe customer ID or browser field cannot establish ownership.
2. Verify the native schema and real company-owned product/account/tax/currency mappings for each source type. Preserve USD minor-unit source amounts and TNGo's fiscal configuration; neither taxes nor FX may be guessed.
3. Add a narrowly scoped server transport and durable operation record with stable external reference, immutable source hash/version, request idempotency and unknown-outcome reconciliation before any retry. Reuse the draft-order projection pattern; do not expose arbitrary RPC.
4. Record exact native invoice IDs/status/source references returned by Odoo, re-read company and partner ownership, and expose only the verified customer's records through the existing account gate. No invoice document or amount should be inferred from a mere receipt.
5. Treat every recurring period as one invoice identity. The current outbox entries are cumulative snapshots/observations: never sum each retry/refund/refresh snapshot as another sale. Handle refund credit-note/reconciliation, dispute holds and native posting state separately.
6. Prove another company/customer denial, replay after lost acknowledgement, conflicting mapping/source, cancellation after invoice outage, refund conservation and native read-back. Real native invoice acceptance is still required after isolated tests.

That discovery checkpoint did not claim native invoice transport, posting, partner mapping or Odoo invoice browser acceptance. The subsequent implementation below adds synthetic native read/linkage acceptance without activating a production transport.

## Original Tasks 5 and 11: actual Appointment groundwork

At the initial 78559f6 discovery checkpoint, no native Appointment availability/reservation/cancellation implementation, booking table/API, instructor booking UI or metered booking-data ledger was found in this branch or preserved primary lib/app/docs. Parent confirmed no additional implementation path is known. The installed Odoo Appointment app is available infrastructure; it is not evidence that the TNGo booking journey already exists.

Reusable foundations already present:

- Verified customer context and exact Clerk subject gates; accepted channel invitations and subject-bound channel memberships/workspaces; instructor channel type and existing Course Studio/course access. Reuse these ownership records instead of introducing a second identity system.
- academy-odoo-links.ts and the scoped private Odoo catalog bridge demonstrate native-to-local record mapping with source sequence/hash, freshness, conflicts and archived/restricted state.
- tngo-enquiries.ts, tngo-enquiry-routing.ts and Odoo enquiry delivery/reconciliation provide bounded intake, server-owned destination mapping and idempotent delivery evidence. Existing enquiry receipts explicitly do not confirm a booking.
- Odoo preparation/operations and accounting receipts provide fixed-scope source snapshots and paired outbox/audit patterns. Existing operations source kinds are distribution_plan, editorial_draft, partner_message and newsletter_audience; none implements Appointment scheduling.
- commerce-policy.ts already supports booking revenue at 18% of gross. Instructor monthly fee is zero. Instructor dataCharge is per_booking with status unconfigured and rateMinor null. This is policy, not measured usage or an issued booking charge.
- Existing course Stripe-test checkout and subject-bound billing offer tested payment primitives. They must not be relabelled as paid Appointment reservations without a booking-specific authoritative source.

Required completion remains: verified instructor-to-native appointment/resource mapping; real availability including timezone/capacity/current source revision; atomic reservation/cancellation with stable booking identity and contention-safe reconciliation; account-isolated booking history; explicit confirmed/unknown/canceled states; provider-observed usage tied to one confirmed booking with immutable measurement/source/version; and reconciliation/refund evidence.

A data usage receipt can be recorded before pricing is agreed. Monetary data charge must remain null/unconfigured until a separately approved, versioned tariff exists. Do not multiply provider list prices, estimate bandwidth, default missing rates to zero, or deduct a guessed amount. Universal 18% gross policy remains separate from measured data costs and applies to real booking gross once an authoritative paid-booking source exists.

This is an implementation map for continuing the original scope, not a new permission gate or a replacement for the existing application.

## Subsequent 0056 implementation checkpoint

The initial gap inventory above is preserved as discovery history. Migration 0056 now adds durable, scoped native booking observations, exact-account/instructor history pages and APIs, pending local cancellation requests, and immutable versioned provider measurements with null tariffs. The actual native schema was inspected read-only and the implementation was verified with synthetic native/provider transports; see docs/testing/evidence/INSTRUCTOR-BOOKINGS-20261008/CHECKPOINT.md and docs/testing/evidence/ODOO-APPOINTMENT-SCHEMA-20261008/README.md.

This closes the local history and measured-data evidence foundation gap, not native reservation execution. Website 1 currently has zero appointment types. The installed availability method is known, but an atomic reservation/idempotency contract, real availability journey and remote cancellation execution remain unverified/unimplemented. Production transport/mapping composition, native paid-booking/invoice linkage, pricing and live acceptance remain outstanding. Clerk account verification and instructor membership do not satisfy the separately clarified day-one real-person/no-bot requirement.


## Subsequent native Creator invoice read/linkage and booking composition

The native invoice increment after cc87ee4 adds an exact committed Creator-invoice source, actual-schema native read adapter, immutable idempotent audit/outbox linkage, protected account invoice API and billing-page observations. Refund credit notes, full refund/reversed state, stale provider-source holds, concurrent binding prevention and another-account denial are tested. Native invoice failure leaves test subscription cancellation available. createTngoNativeCommerceInterface composes the existing booking, measurement and invoice readers with explicit inactive native-write capabilities.

Evidence and current closure gaps: docs/testing/evidence/ODOO-NATIVE-INVOICE-20261008/CHECKPOINT.md. Live native transport/mapping provisioning, invoice/credit creation and posting, account balances/downloads, multi-line/tax/non-USD handling, atomic native reservation and remote cancellation remain incomplete. No company fiscal setting, credential, access policy or live record changed. This is a tested observation/linkage increment, not full native commerce completion.
