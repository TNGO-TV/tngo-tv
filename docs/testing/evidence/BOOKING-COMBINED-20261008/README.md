# Booking acceptance and remaining revenue work — 8 October 2026

The combined application at bda1095 passes type-check, lint, production build and all tests: 1,903 total, 1,893 passed, 10 skipped, zero failed. The complete 62-migration rehearsal preserves 96 baseline tables and 37 fixture rows, with zero foreign-key violations and integrity OK.

## Original Task 11 accepted

Canonical isolated technical acceptance is now **6/15**: tasks 2, 3, 4, 6, 7 and 11. No accepted task is reopened. No original criterion was changed and no production/provider activation requirement was added.

The independent frozen review matches all nine implementation hashes to 5554797f63f519d2402203c2d326961b45a4b52f. It records 73 focused tests, 12 additional scope/race probes and 11 actual component/API browser journeys. Each unchanged Task 11 criterion passes: zero Instructor monthly fee and 18% verified gross deduction; durable scoped booking data with safe retries; and explicit null/unpriced tariffs with refund, cancellation and reconciliation behavior.

The candidate is integrated as 077ef9e, and bda1095 adds the shared schema/journal/rehearsal. [Independent frozen acceptance](../BOOKING-PAYMENT-INDEPENDENT-20261008/frozen-acceptance.json) and [implementation evidence](../BOOKING-PAYMENTS-20261008/README.md) distinguish synthetic provider execution from real tenant configuration. Native reservation/cancellation belongs to Task 5 and is not claimed complete here.

## Task 9 remains open: a concrete existing partial-refund gap

The policy is shared by Academy, Creator subscriptions, merchandise, advertising and paid bookings. The paid-booking gap is now covered. However, the actual Academy webhook still records a successful refund smaller than the order gross as refund_partial_ignored. The committed Academy source recognizes only full_refund_revoked, and the course accounting projection allocates either no refund or the whole gross.

This leaves the original requirement for partial-refund evidence, allocation and reconciliation incomplete for that actual revenue adapter. It is a specific source behavior, not an activation or paperwork requirement. Continue by storing exact immutable successful refund identities/amounts, reconciling cumulative refunds with the paid source, preserving active course access for partial refunds, and applying existing full-refund access rules when the verified cumulative amount reaches gross. Replay, partial/full sequences, disputes, cross-account scope and minor-unit conservation need executable regression coverage. No real refund or charge is authorized by a source test.

Relevant source: app/api/webhooks/stripe-academy/route.ts (refund_partial_ignored); lib/server/odoo-academy-order-source.ts (full_refund_revoked); lib/server/commerce-accounting.ts (financialState). The remaining all-stream review must assess actual adapters, not count the policy helper alone as complete revenue integration.

## Task 13 remains open: actual owner entrypoint composition

Flares placement/review/disclosure/release/withdraw behavior and the advertising accounting reader/service/customer views have passing isolated evidence. The exact remaining part of the third original criterion is usable payment/accounting linkage through the application's owner workflow.

app/api/studio/advertising-accounting/route.ts constructs createAdvertisingAccountingHttp with only the database. The resulting native link/reconcile service has no native reader, so those customer-facing workflow actions cannot complete through the actual application entrypoint. Constructor-injected service/browser tests demonstrate the implementation, but do not fill that missing wiring. Continue the dedicated protected VPS bridge composition, then exercise the real route/service flow. Do not add live activation as a technical closure gate.

## Continuing work and platform correction

The booking bridge is being implemented as a dedicated capability using the existing VPS push/pull pattern. Odoo credentials remain on the VPS and Stripe credentials remain at their existing Worker boundary. Root's source route has six passing authentication/body/privacy tests; its service integration is still unfinished and is not included in the verified bda1095 result.

The current Online 20 tenant does not expose the custom Python delivery method or fields. The fresh native capability receipt is preserved under NEXT15-MERCHANDISE-20261008/online20-capability. The isolated Odoo 19 addon proof remains valid component evidence and is excluded from the current tenant deployment claim. An Online-compatible data/server-action contract is being investigated without installing or running live actions; no hosting migration is assumed.

Legacy R2 custody recovery is integrated and verified. Independent broadcast capture remains unfinished, as do the documented selected-provider/regional checks. Academy homepage/category redesign remains held. All existing lanes continue.

## Restore-verified VPS checkpoint

Committed source5b45a40 (verified applicationbda1095):1,780files match their Git blobs after bundle verification, bare restore/fsck and archive extraction. Receipt: /home/ammosync/.tngo-odoo/backups/next15-booking-online20-20261008T121724Z/CHECKPOINT-RECEIPT.json
SHA-256: 1350d002a77eadb961b302c2f8a482b342c108e795f679c802ba013d471b8745

Root,Merchandise andCommerce unfinished working overlays were stable and are recorded separately. Media committed during capture: the initial overlay is explicitly unstable, never described as verified. Its immutable9d1e3d1 supplement restores all1,726files: /home/ammosync/.tngo-odoo/backups/next15-booking-online20-20261008T121724Z/media-capture-frozen-supplement/SUPPLEMENT-RECEIPT.json
SHA-256: 3e52d9a9a768efde32579dc8b7a89df9ce63a0b12d6d2c483a8f58ede1d555bb

VPS-only source/evidence; excludes live databases/customer media/secrets/provider state. Earlier receipts unchanged. Media primitive is not whole Task14 acceptance. No deployment.

Following this backup,d2654e7 integrates the capture primitive; its four canonical groups/twenty Python tests pass. Combined verification awaits the in-progress booking bridge composition.
