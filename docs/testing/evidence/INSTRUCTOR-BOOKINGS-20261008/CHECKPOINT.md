# Instructor booking observation and usage checkpoint — 8 October 2026

This increment extends the existing account, instructor membership, Odoo ownership and paired audit/outbox foundations. It does not complete the original booking/reservation or native invoice tasks.

## Implemented

- A native Odoo reader checks actual installed model relationships: website 1 belongs to company 1; appointment type belongs to website 1; assigned staff/resource belongs to company 1; exact server-owned customer subject maps to the native booker; all booking lines retain event/type ownership. Native appointment.type and calendar.event have no company_id in this tenant. Email-only or browser-provided native IDs are never accepted as ownership proof.
- Migration 0056 preserves immutable native booking identity/period/customer/instructor mapping, monotonic source observations and confirmed/canceled history. Concurrent retries and lost acknowledgements reconcile with an exact paired audit/outbox receipt.
- Customer and instructor history pages use the existing visual system and protected account context. Instructor revocation removes instructor access without deleting the customer's own history. Account changes remount the client workspace.
- Cancellation requests are saved locally and stay pending until a later native Odoo observation confirms cancellation. There is no remote cancellation consumer or execution in this increment.
- Provider-observed bytes are accepted only through a trusted server reader, tied to a previously confirmed booking and measurement interval. Corrections append a source revision; displayed totals use the latest revision without counting prior revisions twice. No public route accepts browser-supplied measurements.
- Instructor monthly fee remains zero, platform allocation policy remains 18% of verified gross, and every data tariff/monetary charge remains null. No booking revenue or deduction is inferred from an unpaid or unlinked record.

## Verification

26 focused tests passed, zero failed/skipped. Typecheck without incremental output, targeted lint and the VPS production build passed. Six Chromium journey checks passed using the actual pages/components, handlers, native reader and migrated SQLite. Verified identities, native provider responses, measurements and header are explicitly synthetic. Screenshots cover desktop and 768/390/320 widths; no horizontal overflow or browser errors. Read outage/recovery, cancellation pending/confirmed, corrected measurements, instructor revocation, same-email other-account denial and anonymous denial were exercised.

See verification.json, browser-checks.json, compressed command logs and the image evidence. The whole suite was not rerun solely to re-demonstrate the isolated branch's missing central migration journal; root owns combined verification.

## Actual eligibility basis

Existing verified Clerk subject/email context establishes the signed-in account. Instructor history additionally requires a currently verified active instructor channel/workspace and active exact-subject admin/editor membership. This does not establish a real-person/no-bot check. Day-one person verification remains a separate unresolved requirement; no live access policy was changed or weakened.

## Native state and incomplete work

The read-only Odoo20 audit succeeded with the existing protected client. Website 1 returned zero appointment types. The native calendar_get_available_slots method is documented, but no verified atomic reservation/idempotency method was found. Generic calendar.event.create is not treated as an atomic reservation contract. New booking availability/reservations are therefore truthfully unavailable; no synthetic success is exposed in the application.

The trusted native mapping/transport and measurement reader are injectable server interfaces tested with synthetic fixtures, not activated production integrations. Rescheduling or changing immutable identity/mapping requires explicit reconciliation rather than silent reassignment. The native accounting invoice, tax/product/currency mappings, paid-booking source and refund/reconciliation execution remain incomplete. No real booking, cancellation, payment, invoice posting, message, credential or provider change occurred.

## Integration

Parent commit: 78559f65f8c1c773638cd87496182cc4a1cb5390.
Root owns db/schema.ts and the central migration journal. Append exactly docs/architecture/0056-instructor-booking-usage-schema-appendix.ts.txt and register drizzle/0056_instructor_booking_usage.sql in sequence. Do not duplicate the reserved number or discard its triggers. This branch intentionally does not edit shared navigation; root can add account/instructor booking links when integrating.
