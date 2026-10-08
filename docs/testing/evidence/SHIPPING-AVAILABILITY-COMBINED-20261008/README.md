# Verified TNGo integration checkpoint — 8 October 2026

The original technical acceptance count is **5/15**: shared template controls (2), Brand (3), Creator (4), Business (6), Personal (7). No task is currently reopened. Creator and Business social persistence/public rendering, appearance recovery and atomic artwork authority/revision/audit failures are corrected. Advertising owner-revocation and pending-artwork edit races are corrected and independently verified.

Verified application source: 0aa2dc8e829874e8e942b96ce50cbe06a8d29a38.
Archived source: c9a6ca9b4aa07cffa7c62578e43a6e248034bcdc (following commits change acceptance documentation only).
Combined type-check, lint and build pass. Tests: 1,708 total, 1,698 passed, 10 skipped, zero failed. All 60 migrations preserve 96 baseline tables and 37 fixture rows; foreign-key violations zero and integrity check OK.
Actual-component browser evidence passes: Channel Studio/social/artwork 30, five templates 30, Creator release 6, Instructor availability 16 and shipping 6. Browser/native ingress fixture limitations remain recorded in each receipt. The actual offline shipping addon methods pass 10 checks; actual Odoo/PostgreSQL installation/locking is not claimed.

## Durable VPS backup

Receipt: /home/ammosync/.tngo-odoo/backups/next15-shipping-availability-reviewed-20261008T111631Z/CHECKPOINT-RECEIPT.json
SHA-256: bd2cc64fc3cb7520c9c1fdf2d42372d323b79f2aeb20aa019694d4004ff9ed73

The integration Git bundle verified, bare restore passed git fsck, and all 1,552 archive files matched their Git blob hashes. Three unfinished lane HEADs were independently bundled, archived and restored; their working overlays and byte hashes were captured consistently and labelled unfinished/unaccepted. Earlier backups remain intact. Exact paths/revisions are in checkpoint.json and the external receipt.

## Remaining implementation

- Instructor availability is implemented and reviewed. Protected native account/offering composition and atomic reservation/cancellation remain incomplete.
- Native Odoo adapters and configured roundtrip composition remain incomplete; installed apps are not counted as wired features.
- Creator native invoice PDF is in progress; native invoice creation/posting and provider configuration remain separate gaps.
- Merchandise provider proof must match the installed Odoo contract. Templates is fixing exact checkout-order/payment corroboration, shipping outage retry and the confirmed concurrent rate-claim token-adoption race. Reselection, fulfillment/refund execution and native addon installation/real execution remain open.
- Advertising 0060 is checkpointed in the Commerce lane with 52 tests and 10 browser checks, but is not integrated or runtime-configured at this source.
- Remaining original domain/routing, all-stream accounting, paid-booking, independent-original and provider/regional-measurement criteria continue.

The backup excludes secrets, runtime dependencies, production databases/customer media and provider state. No next15 production deployment, live native/payment activation, credentials or access changes occurred. Academy homepage/category redesign remains on hold. This checkpoint does not stop the existing lanes.
