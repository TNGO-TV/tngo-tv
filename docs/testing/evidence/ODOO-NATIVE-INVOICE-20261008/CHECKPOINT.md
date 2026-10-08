# Native Creator invoice linkage and booking composition — 8 October 2026

Parent: cc87ee4f1797b79b0b917b6632ed53c09261da8b. This is the next implementation increment within the original approved build, without a new migration or live feature activation.

## Completed implementation

- createCommittedCreatorInvoiceSource reads the actual Creator invoice/subscription row and requires the corresponding immutable provider-event hash plus exact paired audit/outbox evidence. Scope remains org_tngo, company 1, website 1, USD100 monthly, Stripe test mode and exact Clerk account subject.
- createNativeCreatorInvoiceReader accepts a trusted fixed read transport and exact server-owned invoice/partner/product/currency mapping. It validates website/company, native invoice and line ownership, current currency decimal precision, exact source reference and gross amount. Money converts decimal text to integer minor units without floating-point multiplication or implicit rounding.
- Native credit notes must belong to the same invoice, company, website, partner, product and currency. Posted paid credits must exactly match the cumulative verified provider refund before reconciliation is matched. Provider disputes stay held; unpaid native invoices stay pending. A fully refunded invoice in native reversed state is supported.
- observeNativeCreatorInvoice saves an immutable observation through existing atomic audit/outbox tables. Guarded inserts prevent concurrent rebinding to another native invoice. Retries and post-commit acknowledgement loss reconcile without duplicate evidence. Changed source during native read, same-timestamp conflicting native evidence, backwards source revisions and altered/missing paired receipts are rejected.
- /api/account/invoices and the existing /account/billing page expose only the signed-in account's invoice observations. A source change marks the prior native observation pending. Invoice outages hide native records and leave the existing subscription controls available; actual test cancellation during the invoice outage was browser-tested.
- createTngoNativeCommerceInterface composes the existing Appointment reader, durable booking observations and measured usage alongside native invoice observations. It accepts trusted server dependencies and has no reservation, remote cancellation, invoice create/post, provider activation, credential or public-RPC method.

## Validation and provenance

82 focused tests passed, zero failed/skipped. Typecheck without incremental output, targeted lint, production build and diff checks passed on the VPS. Five new native invoice browser journeys and all eleven existing Creator billing journeys passed. Desktop and 768/390/320 widths were checked without overflow; desktop and mobile images were visually inspected.

Actual code exercised: BillingPage, CreatorSubscriptionWorkspace, invoice/subscription handlers, committed provider source reader, native invoice adapter, migrated SQLite, and paired audit/outbox persistence. Identities, Odoo/Stripe transport, shared header and failure injection are synthetic and labelled. No browser requests reached an external provider.

The installed Odoo20 field metadata was read through the existing protected client. account.move exposes company_id, website_id, partner_id, currency_id, native states, monetary fields and reversal linkage. account.move.line exposes exact product/quantity/amount/tax fields. schema.json contains only model metadata, not customer invoice records. No credential was printed, copied or changed.

## Original task closure gaps

Task 10/12: Native Creator invoice observation/linkage and account display are implemented and tested in isolation. The runtime transport and durable mapping provisioning remain unconfigured. No native invoice or credit note was created, posted, paid or exported. Current support is the existing exact USD100 untaxed single-line Creator source; unknown taxes, multiple lines, currencies and exchange rates are held. TNGo's company fiscal country/currency remain South Africa/ZAR. Native account balances, invoice downloads, production mapping lifecycle and live native acceptance remain incomplete. Existing order/source policy and universal 18% gross allocation remain unchanged; observations are not another sale or ledger posting.

Task 5/11: The tested server composition now connects the existing booking and measurement adapters, but real availability/reservation execution remains unavailable. Website 1 has zero native appointment types in the prior read-only audit, and no verified atomic reservation/idempotency method. A local cancellation request is not native cancellation execution. Paid-booking invoice linkage and data tariffs remain incomplete/null. No guessed data fee or booking success is introduced.

Identity: existing verified Clerk account context is not real-person/no-bot verification. No live access policy changed.

## Integration

No schema, journal or shared navigation edits. AGENTS.md includes only the current owner-direction preamble brought forward from root commit 98863e6, superseding historical checkpoint-stop instructions. Integrate after cc87ee4 and the parent's central 0056 schema/journal update. The protected account route and billing page are ready for combined verification; production transport remains inactive.
