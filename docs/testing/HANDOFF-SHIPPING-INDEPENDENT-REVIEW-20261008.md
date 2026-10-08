# Independent shipping review — 2026-10-08

Reviewed integrated shipping 0059 / 768f34d and schema 3a4138b, without implementation edits.

Two actual failures were reproduced and sent to the implementation owner:
1. An initial order-read outage, or a delivery-action outage followed by a failed recovery read, leaves the page asking to reload with no in-page retry action. The private address is cleared.
2. A completed competing carrier selection can be overwritten by an older in-flight rate request because change() adopts a later row/token after its successful batch. The reproduction uses two actual service calls and migrated SQLite. No confirmation or payment is called.

Existing checks pass: 27 shipping service/adapter tests, 10 actual native-addon offline tests, all six existing shipping browser journeys. Seven extra native control-flow probes pass: scope/content changes at lock requests, pending payment, ACL denial, and ambiguous native exception rollback. Real PostgreSQL locks and Odoo execution remain unproven; no acceptance of provider compatibility is implied.

Full before evidence and exact independent probes: docs/testing/evidence/SHIPPING-INDEPENDENT-REVIEW-20261008/. The review JSON records source hashes, findings and limits. Current finding status is open pending implementation-owner correction and independent rerun.
