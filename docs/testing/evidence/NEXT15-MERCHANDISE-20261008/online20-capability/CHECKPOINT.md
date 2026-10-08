# Odoo Online 20 merchandise capability receipt

Observed 8 October 2026; source checkpoint e2a9747bd597247692c9989d442d956e8c6ce335. This is a read-only tenant capability audit, not native merchandise execution acceptance.

## Actual tenant and operation boundary

The fixed tenant is https://tngo-tv.odoo.com. Its version endpoint returns 20.0+e, server series 20.0. The existing protected VPS helper validates credential ownership/modes and reads the key only into memory. No key was printed, copied, committed, sent to a new origin or used in a browser. Redirects and inherited proxies were disabled; normal TLS verification remained enabled.

Saved receipts cover version_info; authenticated /doc-bearer/<fixed-model>.json on ten relevant models; fields_get on nine fixed models with company 1/site 1 context; and one read-only, limited server-action metadata query. No business method, action code, installation, provider configuration, order, payment, mail, carrier or fulfillment mutation was executed. A first action-query shell invocation failed before Python execution with an indentation error; the corrected fixed read-only query returned HTTP200.

## Current native contracts

- sale.order exposes native create/read/search_read/write, action_confirm/action_cancel and set_delivery_line(carrier, amount). The latter's ORM-record argument is not evidence that a numeric JSON ID is supported.
- choose.delivery.carrier exposes create/read/search_read/write, update_price() and button_confirm(). Its order, partner, carrier, currency and native price fields exist.
- payment.transaction exposes native transaction fields, action_confirm() and action_refund(amount_to_refund=None). Metadata is not authorization or proof of a composed TNGo payment/refund contract.
- account.move/account.move.reversal and stock.picking expose the ordinary invoice/reversal/validation methods recorded in native-methods.json.
- payment.provider exposes active/code/company_id; state is absent. The implementation's prior correction requiring independent Stripe test evidence remains necessary.
- ir.actions.server exposes run() and field metadata for code/multi actions; base.automation and base.import.module expose their recorded native interfaces. Their presence does not prove install entitlement or a safe TNGo action implementation.

No inspected model exposes tngo_confirm_delivery. sale.order lacks tngo_merchandise_test_order and tngo_delivery_confirmation. The guarded Python-addon callback is therefore not a deployable shipping contract on this Online tenant.

The exact ir.actions.server query searched only TNGo-named actions bound to sale.order or choose.delivery.carrier, selecting id/name/state/model/binding, with a 101-row completeness sentinel. It returned zero rows. This rules out a visible action matching that specific query; it does not claim that all differently named or inaccessible actions are absent. No action source/code was fetched.

## Reconciliation with prior recorded decisions

The pre-existing /srv/ammosync/workspaces/tngo-odoo-integration/docs/ODOO-LIVE-VERIFICATION.md already identifies version20.0+e and distinguishes XML/JavaScript importable Online modules from Python addons requiring an appropriate runtime. This fresh audit agrees with that record; it does not replace the existing application or assume a hosting migration.

The eight ORM/savepoint cases and actual two-transaction PostgreSQL concurrency case under native-odoo19-acceptance remain valid evidence for their isolated Odoo19.0-20260908 executor. They do not establish Odoo20 compatibility, Online installability, authenticated JSON-2 composition, real carrier/provider execution, or a production release.

## Exact Online transaction still required

A suitable Online implementation must invoke one native server transaction with a fixed, reviewed action identity and server-owned request mapping. Within that transaction it must:

1. Bind the current authenticated native principal, TNGo company1/site1, mapped customer/delivery partner, eligible test order, exact wizard/carrier and request reference.
2. Serialize concurrent delivery/payment decisions on the order; re-read order lines, address, carrier, current payment attempts and the expected prior receipt after serialization.
3. Validate expected normalized contents/revisions and exact native currency/amount, recalculate the rate, apply the native wizard, then verify the resulting native delivery line.
4. Persist an exact request/result receipt atomically with the delivery mutation; replay the current receipt without confirming twice and preserve prior receipts during an explicit reviewed re-selection.
5. Roll back every native mutation/receipt on failed guards; preserve ambiguous transport outcomes for lookup-only reconciliation.
6. Prevent arbitrary action IDs/model names/fields, browser authority, customer-selected rates/taxes/FX or unreviewed fulfillment changes.

Separate update_price and button_confirm HTTP calls do not provide this transaction. Native button_confirm metadata exposes no expected revision, request receipt or compare-and-swap parameters. ir.actions.server.run is an existing possible invocation mechanism, but the exact safe action/data definition, ACLs, concurrency serialization, receipt storage and Online execution still require implementation and isolated verification. This receipt does not assert that server-action safe evaluation supports arbitrary SQL/imports or that a multi-action sequence alone satisfies the contract.

Continue the bespoke TNGo storefront/cart/order experience, closed native reads and schema-aligned contract tests while this narrow composition is implemented. Keep delivery explicitly unconfigured until the actual Online contract is accepted. There is no requirement here to migrate hosting, purchase a plan or create new credentials.

## Source status and protection

The live request handler still constructs merchandise commerce without a native transport. No runtime activation changed. The uncommitted JSON-2 candidate was preserved separately; its inactive custom-method branch is not accepted as the Online deployment path. No source-only or synthetic transport result is counted as a live native order/checkout/fulfillment success.
