# Native booking payment accounting candidate — 8 October 2026

This continues existing instructor booking/usage code. It observes financial evidence; it does not create reservations, make charges, post invoices, cancel native appointments, alter eligibility, or set a data tariff.

## Implemented

- Actual installed Odoo20 field evidence is in BOOKING-PAYMENT-SCHEMA-20261008 (a4b3e326). The verified chain is appointment.type/calendar.event → exact calendar.booking → exact sale.order.line/single-line sale.order → exact account.move and its product line.
- Fixed org_tngo/company1/website1, exact customer/instructor mapping, product/currency identity, current appointment receipt, native ownership and line membership, complete bounded searches and post-read rechecks are mandatory.
- Native provider active/code=stripe only selects the provider. Exact native transaction reference → Stripe PaymentIntent description, customer/currency/gross and linked Charge with livemode=false prove the test payment. Each negative native child refund binds to its exact successful Stripe Refund and original verified test PI/Charge. Stripe Refund has no livemode field. Empty child order relation uses its verified native source transaction; conflicting relations fail.
-0061 retains immutable financial identity and sequenced observations. Current booking version/hash is checked in the same atomic batch as paired audit/outbox. Partial receipts roll back; lost acknowledgements and concurrent retries converge. Only the latest snapshot is deduplicated, allowing dispute open/clear/reopen.
-18% uses full native gross including recorded tax, before any provider fee. No tax rate or provider fee is invented. Verified two-decimal native currency is preserved; no FX occurs. Minor-unit conservation applies to partial/full refunds. Payment/refund cannot regress.
- Existing createTngoNativeCommerceInterface composes the closed native transport, actual reader, appointment reader and ledger via bookings.observePayment. Protected credentials/mappings come from the trusted caller; no public API accepts native mappings, payment proof or native IDs.
- Actual account/instructor booking pages display explicit test payment state, gross/paid/refunded and instructor allocation. Current account selection/post-read instructor membership protect output. Cancellation does not imply refund. Account switch aborts obsolete responses. Malformed HTTP200 and read outages clear stale data and recover.
- Immutable measured data revisions remain separate: instructor monthly fee0, tariff null, amount null/unpriced. Verified email remains separate from person verification.

## Validation

Exact focused test/build logs are adjacent. VPS type-check (npx tsc --noEmit --incremental false), focused ESLint and production build passed. Browser acceptance uses actual pages/components/handlers/closed financial transport/migrated SQLite, with explicitly synthetic verified identities, native/Stripe records, measurements and header.11 journeys passed at1440/768/390/320px; no page/route errors. The390px refund screenshot was visually inspected: approved fonts/colors, no horizontal overflow.

Media's independent12 scope/race probes passed; its separate receipt binds to the frozen commit. Root owns combined verification, schema/journal/rehearsal and release.

## Original criteria

Verbatim Task9/11 criteria are in original-criteria.json. Task11 now has implementation and isolated technical acceptance evidence for every original criterion, subject to integration/independent review. Task9's paid-booking gap is covered; final all-stream reconciliation remains root's combined verification obligation. Native reservation/cancellation write contracts remain separate Task5 functionality, not fabricated payment success. No new deployed-provider acceptance condition is added.

## Runtime state and integration

No live booking, invoice, payment, configuration or access writes occurred. Current Online20 provider metadata did not expose a configured Stripe extension. The tested Stripe path is source implementation with synthetic transport, not a current native configuration/activation claim. Trusted runtime composition must supply exact mappings/provider reads; this candidate does not start a worker/job.

Root applies0061 and schema-0061-appendix.txt, preserving0056 and null tariffs. Payment projection needs0061 before serving this source. Run canonical verification/restore rehearsal after integration; no local central-journal pass is claimed.
