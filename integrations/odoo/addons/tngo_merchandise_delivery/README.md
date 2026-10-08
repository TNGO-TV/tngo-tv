# TNGo guarded merchandise delivery

This additive Odoo 19 addon supplies one native confirmation transaction for the TNGo test-order shipping workflow. Source has been installed and tested in an isolated Odoo19.0-20260908/PostgreSQL16 executor with synthetic data: eight native ORM/savepoint journeys and a real two-transaction lock/replay test passed. It has not been installed in the current SaaS tenant or activated in production. No live database, carrier, payment provider, order, or dispatch was changed.

## Native contract

The ordinary delivery wizard computes prices with update_price and applies them with button_confirm. Separate JSON-2 calls cannot make the intervening review atomic. This addon keeps those native methods and wraps confirmation in one transaction and rollback savepoint.

The public method is choose.delivery.carrier.tngo_confirm_delivery. JSON-2 arguments are ids=[wizardId], expected=<NativeDeliveryConfirmation>. The TypeScript helper guardedMerchandiseDeliveryBridge supplies that exact call and company/website context; nothing automatically enables it.

The expected payload fixes the TNGo native company and website at 1, currency USD and mode test. It includes account-mapped partner/delivery partner, order/wizard/carrier identity, exact selected minor-unit amount, native revisions, normalized order/address fingerprints, and the local audited operation key. The native client order reference must belong to the same operation. The method:

- Requires the existing configured administrator bridge and an explicitly marked tngo_merchandise_test_order. It grants no roles. Existing native orders are never marked automatically.
- Locks the order, wizard, order lines, mapped partners, carrier and existing payment transactions. It invalidates cached records before checking scope and current evidence.
- Checks order and address content as well as second-precision native write dates; equal timestamps alone do not approve changed contents.
- Recalculates the rate natively under the transaction and rejects any changed amount. It writes no customer-supplied tax, FX, rate, stock or fulfillment state.
- Calls the native wizard confirmation, checks its delivery line, then stores the exact request fingerprint and operation receipt on the order.
- Returns a typed rejection only after the savepoint has rolled back the native changes. Transport failures and malformed responses remain ambiguous.
- Replays the same current native operation receipt without repeating confirmation; an inconsistent or superseded operation is rejected. A new reviewed selection must supply the exact previous operation key and request fingerprint under the order lock. Its receipt preserves all earlier receipt entries in history without modifying them; the method is bounded to 100 receipts per native test order. The readonly native JSON is not claimed to be tamper-proof against privileged database administrators. TNGo application retries use lookup-only reconciliation and verify the exact receipt before adopting a quote.

Re-selection is explicit in the account order page. It reloads current native address/order evidence, hides obsolete totals, obtains and reviews a new native rate, and compares the preceding receipt at confirmation. A pending native confirmation remains lookup-only. Local checkout and re-selection claims share an atomic SQLite guard, and existing native draft/pending/authorized/done payment attempts block shipping changes. Only cancelled or failed native payment attempts are eligible. Native checkout integrations must honor the same order lock when starting a payment; a real PostgreSQL integration test remains necessary to prove that deployment-specific concurrency boundary.

The test-order marker and receipt fields are not payment activation. The method does not confirm a sale, issue a payment, reserve stock, validate a picking, create a label, or send a message. Carrier quotation connectors may have their own external behavior, so native acceptance should use an isolated fixed-price test carrier before any external carrier configuration.

## Separate compatible-runtime route (not the current Online deployment)

The current approved target is Odoo Online20.0+e. This Python addon is excluded from that current deployment path: fresh installed metadata exposes neither tngo_confirm_delivery nor its two sale.order fields. The existing TNGo merchandise HTTP handler remains unconfigured; these tests do not activate a bridge. The saved Online capability receipt is docs/testing/evidence/NEXT15-MERCHANDISE-20261008/online20-capability/CHECKPOINT.md.

The historical integration record already identifies XML/JavaScript importable modules as an additional Online-compatible route. Their availability does not establish a reviewed atomic shipping action. Preserve and implement that Online route where its exact contract is supported; do not assume a mandatory hosting migration.

Custom Python modules require a compatible self-hosted Odoo installation or Odoo.sh development/staging project. Odoo documents that Odoo Online databases do not support custom modules. Do not treat the existing SaaS API access as evidence that this addon can be uploaded or installed there. Odoo.sh also requires a compatible major database version; an Online minor release must not be assumed import-compatible.

Use the existing repository and database foundations:

1. On a compatible isolated Odoo 19 executor, add this module directory to the configured addons path, with the existing delivery and website_sale dependencies. Odoo.sh can discover the module from its project repository.
2. Install and test in a separate development/staging database with outbound payment, mail, dispatch and carrier actions inactive. Preserve the current database and backups; this document does not direct an overwrite or migration.
3. Exercise the real JSON-2 route with scoped synthetic customer/product/pricelist/carrier records: successful quote, same-operation replay, changed rate/address/order within the same second, foreign account/company/website, missing test marker, payment already started, concurrent requests, and rollback after native confirmation.
4. Confirm actual PostgreSQL lock behavior, native field availability, precise rounding/revision serialization, and commit-versus-reply-loss recovery. The offline harness cannot prove these installation-specific properties.
5. Only after that native acceptance, explicitly supply the guarded bridge callback to the protected server-side transport. Never substitute a direct button_confirm call, a browser-provided URL or a generic arbitrary-model reader/writer.

The current protected metadata audit reports an Odoo20 native schema; this addon source targets Odoo19. Its methods, fields, locks and price serialization need explicit compatibility verification or a port on the chosen staging major. No compatibility with the current tenant is claimed.

There is no change here to the current Odoo hosting plan, credentials, database, provider activation or deployment configuration.

## Local source checks

Run on the existing VPS checkout:

    python3 tests/odoo_merchandise_delivery_guard_test.py
    node --test tests/merchandise-shipping.test.mjs

The Python suite executes the actual addon methods with an explicit ORM-shaped harness and tests savepoint rollback, scope, fingerprints and idempotency. It does not run Odoo or PostgreSQL. The TypeScript suite runs the real adapter/service against migrated SQLite and a synthetic native contract.

## Evidence and sources

Metadata-only fields_get evidence is saved with the merchandise shipping checkpoint. It proves schema availability, not native method execution or addon installability.

- [Native delivery wizard implementation](https://github.com/odoo/odoo/blob/19.0/addons/delivery/wizard/choose_delivery_carrier.py)
- [Native carrier rate implementation](https://github.com/odoo/odoo/blob/19.0/addons/delivery/models/delivery_carrier.py)
- [Native sale-order delivery behavior](https://github.com/odoo/odoo/blob/19.0/addons/delivery/models/sale_order.py)
- [Odoo Online hosting limits](https://www.odoo.com/documentation/19.0/administration/odoo_online.html)
- [Odoo.sh module development and staging](https://www.odoo.com/documentation/19.0/administration/odoo_sh/first_module.html)
- [Odoo.sh version compatibility and module support](https://www.odoo.com/documentation/19.0/administration/odoo_sh/getting_started/create.html)


## Actual native acceptance
The saved receipt is docs/testing/evidence/NEXT15-MERCHANDISE-20261008/native-odoo19-acceptance/CHECKPOINT.md. Native model tests are under this addon's tests/ directory and run with --test-enable --test-tags /tngo_merchandise_delivery. The separate scripts/acceptance/odoo-delivery-concurrency.py runs through Odoo shell only in the explicitly named disposable database and verifies two real PostgreSQL transactions.

All temporary acceptance containers, their anonymous volumes and the internal-only network were removed after evidence capture. The current SaaS20 schema and an authenticated JSON-2 bridge have not been accepted by these tests.
