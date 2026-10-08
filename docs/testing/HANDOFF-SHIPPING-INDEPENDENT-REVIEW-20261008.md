# Independent shipping review — 2026-10-08

Reviewed integrated shipping 0059 / 768f34d and schema 3a4138b, without implementation edits.

Two actual failures were reproduced and sent to the implementation owner:
1. An initial order-read outage, or a delivery-action outage followed by a failed recovery read, leaves the page asking to reload with no in-page retry action. The private address is cleared.
2. A completed competing carrier selection can be overwritten by an older in-flight rate request because change() adopts a later row/token after its successful batch. The reproduction uses two actual service calls and migrated SQLite. No confirmation or payment is called.

Existing checks pass: 27 shipping service/adapter tests, 10 actual native-addon offline tests, all six existing shipping browser journeys. Seven extra native control-flow probes pass: scope/content changes at lock requests, pending payment, ACL denial, and ambiguous native exception rollback. Real PostgreSQL locks and Odoo execution remain unproven; no acceptance of provider compatibility is implied.

Full before evidence and exact independent probes: docs/testing/evidence/SHIPPING-INDEPENDENT-REVIEW-20261008/. The review JSON records source hashes, findings and limits. Before findings are retained. Both are now corrected in the Templates candidate and independently retested; root integration is tracked separately.


## Independent correction verification

Templates supplied the corrected candidate in its existing checkout. The reviewer made no implementation changes.

- The unchanged A/B race probe now rejects A with DELIVERY_CHANGED, retains B at version4 and creates one wizard. No native confirmation is invoked.
- Both initial and follow-up outage cases now expose Reload order. The actual keyboard action restores the private order from an authorized read at390 and1440 pixels without issuing native writes.
- All eight browser scenarios pass at each viewport, including the six pre-existing shipping journeys. No browser exception or horizontal overflow was observed.
- Six extra receipt corruption/ignored-audit cases still pass against the corrected source.

The after directory preserves unchanged-probe reruns, keyboard recovery results and exact candidate source hashes. This verifies the two corrections; actual Odoo/PostgreSQL, payment-provider compatibility and production activation remain unclaimed.
