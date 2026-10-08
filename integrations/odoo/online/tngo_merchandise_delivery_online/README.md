# TNGo Online reviewed test delivery — source candidate

This separately named module preserves the existing Python addon's identity and evidence. It is an XML/data-module candidate for the existing Odoo Online20.0+e tenant. It contains two manual sale.order fields and one restricted server action; its empty initializer and manifest contain no Python model implementation. Nothing has been imported, installed, executed or activated on the tenant. Actual import and execution have now passed in a separately isolated official Odoo20 runtime, as documented below. The existing bespoke TNGo storefront/cart/order pages remain the customer interface.

## Transaction and data

The action is bound internally to choose.delivery.carrier and restricted to the existing Administration/Settings group. It creates no user/group membership, public website action, menu/button binding, automation, cron, checkout/payment, label or dispatch. Both manual fields are restricted to that group, stored, and excluded from copying an order. x_tngo_merchandise_test_order must be explicitly set only by an accepted protected test-order composition; this action never marks an order.

The fixed invocation is ir.actions.server.run with the reviewed installed numeric ID corresponding to tngo_merchandise_delivery_online.confirm_test_delivery. That ID is a server-owned configuration value, never a browser parameter. The exact context is company1/site1, active_model=choose.delivery.carrier, one active_id and the matching one-element active_ids, plus tngo_delivery. The latter contains exactly:

- expected: the existing NativeDeliveryConfirmation fields, including any exact previousConfirmation.
- requestSha256: the existing protected TypeScript bridge's SHA256 of canonical expected.
- orderSnapshot/addressSnapshot: the canonical arrays whose hashes are already checked against expected.orderFingerprint/addressFingerprint by that protected bridge.

No arbitrary model/field/action reader or executor is proposed. The active record and expected wizard must agree. The action independently compares the full native contents with the supplied snapshots after native locks; it never accepts fingerprints alone as proof of the current contents. It stores the complete request alongside the supplied digest so an exact replay must match every request value. The action does not independently calculate SHA256 and the supplied digest is not represented as a native cryptographic attestation.

Inside one native action transaction, order.lock_for_update executes first. The wizard, existing order lines, mapped partner/address, carrier and existing native payment transactions are then locked. The action invalidates caches, checks scope, current address/carrier/payment state, revisions and full snapshots, rerates natively and invokes button_confirm. The resulting delivery line is verified before x_tngo_delivery_confirmation is written. An uncaught rejection rolls back the transaction; the bridge must not reinterpret a malformed/error response as a successful apply or blindly retry a mutation.

An exact current receipt replays without applying twice. An explicit new selection must bind the exact prior operation key/digest. Prior entries are preserved in bounded history (100 entries). The JSON field is not tamper-proof against privileged native administrators. A concurrent native checkout implementation must use the same order lock and recheck its accepted delivery evidence; this candidate does not claim to guard an unrelated checkout writer.

## Protected adapter and remaining runtime integration

The current deployed request handler has no native merchandise transport. The protected source adapter is implemented in lib/server/odoo-online-merchandise-delivery.ts and its closed HTTP transport in lib/server/odoo-merchandise-json2.ts. They verify the exact external action/group identities, native model, source hash, unbound/private state and canonical snapshots; only an explicit server-owned descriptor allows fixed action dispatch and x_ aliases. The absent Python-addon endpoint is rejected. Complete receipt request/history hashes and identity are verified before private snapshots are discarded from the existing reconciliation DTO. No actual installed descriptor, key loader or runtime activation has been supplied.

The source composition enforces the following contract; actual installed/native execution must still be accepted:
1. Reuse existing exact account/customer/company/site binding and immutable local request identity.
2. Read the exact native order/address snapshots through the closed merchandise reader; compare their hashes to the reviewed expected payload before action invocation.
3. Resolve only the accepted installed action ID, verify its reviewed model/state/group/source revision, and send no automatic mutation retries.
4. Verify the exact result shape and reconcile unknown outcomes by reading the same order's exact receipt. Both its complete request and digest must agree with the pending operation.
5. Keep test-only payment proof and explicit awaiting-delivery/unconfigured states. No remote action or installation is enabled by the source's presence.

## What has been tested

The actual XML action code passes 13 isolated behavioral/rollback tests using the existing synthetic shipping fixture. These cover full-content drift within one native timestamp, ownership/scope/marker, rate change, order-first lock contention, pending native payments, post-confirm rollback, exact replay and re-selection/history. The fixture emulates native locking and outer transaction rollback; it does not prove PostgreSQL or tenant behavior.

The source also passes the exact official Odoo20 bytecode/name validator, loaded from the saved hash-checked upstream source, plus three forbidden-operation negative controls. This is opcode/name acceptance on Python3.14.4, not full safe_eval runtime policy, current Online execution, import entitlement or native concurrency acceptance. A synthetic harness initially lacked Odoo's standard-library import shim used by datetime.strftime; correcting the harness to match upstream restored all 12 passes without weakening action source.

The corrected source additionally passed actual XML import via base.import.module.import_module, full native safe_eval, 18 native/savepoint cases, real two-transaction PostgreSQL lock contention and seven authenticated JSON2 journeys in official Odoo20.0-20260926. The TypeScript transport/bridge were unchanged; a test-only fetch adapter routed requests into the internal executor. Lost-response reconciliation, exact replay, native wrong-bearer rejection and foreign-account denial passed. All test containers, exclusive volumes (including the one-hour synthetic credential) and the internal network were removed and verified absent. See docs/testing/evidence/NEXT15-MERCHANDISE-20261008/native-online20-acceptance. This does not claim installation or execution on the actual Online20.0+e tenant.

Existing 14 Python-addon harness tests still pass; the separately saved eight real Odoo19 tests and real PostgreSQL concurrency case remain distinct evidence.

Commands:
    python3 tests/odoo_online_delivery_action_test.py
    python3 scripts/acceptance/check-odoo20-action-source.py --evaluation-source work/odoo-online20-capability/source/evaluation.py

## Primary evidence and next verification

Current tenant metadata is saved in docs/testing/evidence/NEXT15-MERCHANDISE-20261008/online20-capability. No TNGo-named shipping action was visible in the narrowly scoped query. The candidate therefore defines a new concrete Online contract; it does not claim an already available endpoint.

Official source confirms that the ORM lock helpers are private to remote RPC but available for internal native logic; their absence from the tenant's public method documentation is expected. The actual tenant's field metadata confirms manual JSON types. Isolated Odoo20/data-module import, full action execution, real concurrent calls and protected authenticated JSON2 reconciliation have passed. Current-tenant import entitlement, exact reviewed installed identities and protected runtime composition remain unverified and unconfigured.

Sources: [official importable module tutorial](https://www.odoo.com/documentation/master/developer/tutorials/importable_modules.html), [Odoo20 native ORM](https://github.com/odoo/odoo/blob/20.0/odoo/orm/models.py), [Odoo20 server action execution](https://github.com/odoo/odoo/blob/20.0/odoo/addons/base/models/ir_actions.py), [Odoo20 manual fields](https://github.com/odoo/odoo/blob/20.0/odoo/addons/base/models/ir_model.py), [Odoo20 safe evaluation](https://github.com/odoo/odoo/tree/20.0/odoo/tools/safe_eval).

No hosting migration, purchase, credential change or live installation is assumed.
