# Merchandise delivery re-selection — 8 October 2026
Source parent: 197450ba (provider proof and independently reproduced shipping review corrections).

The existing order page now offers Change delivery method before checkout. It starts a fresh audited shipping revision from the current native order/address and the exact prior native confirmation key/hash. Obsolete totals are hidden while a new native rate is reviewed and applied. Prior local shipping event receipts remain unchanged.

The native confirmation guard compares the preceding receipt under its order lock. It preserves the exact earlier receipt entries in bounded history, rejects superseded operation replays and applies only the new reviewed native rate. Same-current-operation replay remains idempotent; an ambiguous native confirmation remains lookup-only in the application. The native readonly JSON is not represented as tamper-proof against privileged database administrators; the supported method appends unchanged receipt entries and caps history at 100 records.

Checkout verifies the still-current native carrier/receipt/address and includes an exact shipping version/token assertion in the same local transaction as its execution claim. Competing re-selection and checkout cannot both win that local boundary. Any existing noncancelled/nonfailed native payment attempt, including draft, blocks delivery changes.

Validation on the existing VPS checkout:
- TMPDIR=<checkout>/work/tmp node --test tests/merchandise*.test.mjs: 157 passed, 0 failed.
- python3 tests/odoo_merchandise_delivery_guard_test.py: 14 actual-method offline ORM/savepoint tests passed.
- Existing browser harness with TNGO_MERCHANDISE_SHIPPING=1: 10 actual component/API/migrated SQLite journeys passed, including changed address, new review, preserved history, then exact checkout.
- Same browser harness without shipping mode: all 7 checkout/invoice/account journeys passed.
- Nonincremental TypeScript, focused ESLint, npm run build and git diff --check: exit 0.
- Mobile390 rendering inspected. Native/provider responses and auth ingress are explicit synthetic fixtures, not live acceptance.
- The first focused run found one older assertion expecting NATIVE_QUOTE_CHANGED; the current applied-receipt gate correctly rejects earlier with NATIVE_DELIVERY_ORDER_CHANGED. The assertion was updated without weakening rejection.

No D1 schema change, live native records, credentials, provider activation, charges, carrier dispatch or deployment. The addon remains uninstalled and not executed in real Odoo/PostgreSQL. Native payment creation must honor the same native order lock; real staging must prove that deployment-specific concurrency contract. Existing Odoo20 tenant compatibility remains separate from this Odoo19 source contract.

Official native source confirms that set_delivery_line removes the old uninvoiced delivery line before applying its replacement, and blocks already-invoiced delivery lines:
https://github.com/odoo/odoo/blob/19.0/addons/delivery/models/sale_order.py
https://github.com/odoo/odoo/blob/19.0/addons/delivery/wizard/choose_delivery_carrier.py

Task12 remains open for native provisioning/real acceptance and remaining refund/fulfilment execution.
