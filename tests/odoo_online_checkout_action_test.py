"""Execute actual checkout XML using an ORM-shaped fixture; not real native lock proof."""
import ast
import copy
import hashlib
import importlib.util
import json
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace
sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("online_delivery", ROOT / "tests/odoo_online_delivery_action_test.py")
delivery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(delivery)
legacy = delivery.legacy
MODULE = ROOT / "integrations/odoo/online/tngo_merchandise_checkout_online"
ACTION = ET.parse(MODULE / "actions/prepare_checkout.xml").find(".//field[@name='code']").text.strip()

def sha(value):
    return hashlib.sha256(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()

def fixture(physical=False):
    f = legacy.Fixture()
    delivery.attach(f)
    f.order.x_tngo_checkout_preparation = False
    f.order.partner_id.active = True
    f.order.partner_id.company_id = f.order.company_id
    f.order.partner_invoice_id = f.order.partner_id
    f.order.order_line[0].product_id.type = "consu" if physical else "service"
    f.order.carrier_id = legacy.Record()
    f.method = legacy.Record(44, active=True, code="card")
    f.provider = legacy.Record(55, active=True, is_live=False, code="stripe", company_id=f.order.company_id, payment_method_ids=legacy.Records([f.method]))
    f.creates = 0
    f.fail_receipt = False
    f.on_create = lambda tx: None
    if physical:
        delivery.execute(f)
    return f

def payload(f):
    o = f.order
    order_snapshot, address_snapshot = delivery.snapshot_order(f), delivery.snapshot_address(f)
    receipt = o.x_tngo_delivery_confirmation
    expected = dict(nativeOrderId=o.id, partnerId=o.partner_id.id, shippingPartnerId=o.partner_shipping_id.id,
        providerId=f.provider.id, paymentMethodId=f.method.id, totalMinor=round(o.amount_total * 100),
        orderRevision=order_snapshot[11], addressRevision=address_snapshot[11],
        orderFingerprint=sha(order_snapshot), addressFingerprint=sha(address_snapshot),
        deliveryConfirmation={key: receipt[key] for key in ("operationKey", "requestSha256")} if receipt else None,
        currency="USD", companyId=1, websiteId=1, operationKey=o.client_order_ref.replace("merchandise:", "merchandise:checkout:"), mode="test")
    return dict(expected=expected, requestSha256=sha(dict(sorted(expected.items()))), orderSnapshot=order_snapshot, addressSnapshot=address_snapshot)

class Environment:
    def __init__(self, f, request, context):
        self.f = f
        self.context = dict(allowed_company_ids=[1], website_id=1, active_model="sale.order", active_id=f.order.id, active_ids=[f.order.id], tngo_checkout=request)
        self.context.update(context or {})
        self.user = SimpleNamespace(has_group=lambda group: f.admin and group == "base.group_system")
    def __getitem__(self, name):
        f = self.f
        if name == "payment.transaction":
            def create(values):
                f.creates += 1
                tx = legacy.Record(700+f.creates, company_id=f.order.company_id, partner_id=f.order.partner_id,
                    sale_order_ids=legacy.Records([f.order]), reference=values["reference"], amount=values["amount"],
                    provider_id=f.provider, payment_method_id=f.method, currency_id=f.order.currency_id,
                    operation=values["operation"], is_live=False, state="draft", provider_reference=False)
                assert values["sale_order_ids"] == [(6, 0, [f.order.id])]
                f.order.transaction_ids.append(tx)
                f.on_create(tx)
                return tx
            return SimpleNamespace(create=create)
        rows = {"res.partner": [f.order.partner_id, f.order.partner_shipping_id], "payment.provider": [f.provider], "payment.method": [f.method]}[name]
        def browse(ids):
            if isinstance(ids, int):
                return next((row for row in rows if row.id == ids), legacy.Record())
            result = legacy.Records(row for row in rows if row.id in ids)
            result.exists = lambda: result
            return result
        return SimpleNamespace(browse=browse)

def execute(f, request=None, context=None):
    env = Environment(f, copy.deepcopy(request or payload(f)), context)
    scope = dict(env=env, user=env.user, record=f.order, records=legacy.Records([f.order]), UserError=legacy.UserError)
    original = copy.deepcopy(f.order.__dict__)
    normal_write = legacy.Record.write
    def write(row, values):
        if f.fail_receipt and "x_tngo_checkout_preparation" in values:
            raise legacy.UserError("INJECTED_RECEIPT_FAILURE")
        normal_write(row, values)
    legacy.Record.write = write
    try:
        exec(compile(ACTION, "online-prepare-checkout.xml", "exec"), scope)
        return scope["action"]
    except Exception:
        f.order.__dict__.clear()
        f.order.__dict__.update(original)
        raise
    finally:
        legacy.Record.write = normal_write

class CheckoutTests(unittest.TestCase):
    def test_data_only_private_action_and_no_provider_dispatch(self):
        self.assertEqual({p.name for p in MODULE.rglob("*.py")}, {"__init__.py", "__manifest__.py"})
        tree = ast.parse(ACTION)
        for node in ast.walk(tree):
            self.assertNotIsInstance(node, (ast.Import, ast.ImportFrom))
            if isinstance(node, ast.Attribute):
                self.assertNotIn(node.attr, {"sudo", "cr", "execute", "_get_processing_values", "_stripe_create_intent", "_send_api_request"})
                self.assertNotIsInstance(node.ctx, (ast.Store, ast.Del))
        action = ET.parse(MODULE / "actions/prepare_checkout.xml")
        self.assertIn("base.group_system", action.find(".//field[@name='group_ids']").attrib["eval"])
        self.assertIsNone(action.find(".//field[@name='website_published']"))
        self.assertIsNone(action.find(".//field[@name='binding_model_id']"))

    def test_exact_prepare_and_lost_reply_replay_create_only_one(self):
        f = fixture()
        p = payload(f)
        result = execute(f, p)
        self.assertEqual(result, dict(operationKey=p["expected"]["operationKey"], nativeOrderId=200, transactionId=701, prepared=True, mode="test"))
        self.assertEqual(f.locks[0], ("order", 200))
        self.assertEqual(execute(f, p), result)
        self.assertEqual(f.creates, 1)
        self.assertEqual(len(f.order.transaction_ids), 1)

    def test_replay_after_native_payment_state_advance_is_observation_only(self):
        for state in ("pending", "authorized", "done"):
            f = fixture()
            p = payload(f)
            result = execute(f, p)
            f.order.transaction_ids[0].state = state
            f.order.state = "sale"
            f.order.write_date = legacy.datetime(2026, 10, 8, 2)
            self.assertEqual(execute(f, p), result)
            self.assertEqual(f.creates, 1)

    def test_native_card_brand_refinement_is_accepted_only_with_same_primary_and_provider(self):
        f=fixture();p=payload(f);result=execute(f,p)
        tx=f.order.transaction_ids[0]
        tx.payment_method_id=legacy.Record(45,primary_payment_method_id=f.method,provider_id=f.provider)
        self.assertEqual(execute(f,p),result)
        tx.payment_method_id.provider_id=legacy.Record(99)
        with self.assertRaisesRegex(legacy.UserError,"TRANSACTION_CHANGED"):
            execute(f,p)
        self.assertEqual(f.creates,1)

    def test_live_foreign_inactive_provider_or_method_rejected(self):
        for mutate in (lambda f: setattr(f.provider, "is_live", True), lambda f: setattr(f.provider, "active", False),
            lambda f: setattr(f.provider, "code", "other"), lambda f: setattr(f.provider, "company_id", legacy.Record(3)),
            lambda f: setattr(f.method, "active", False), lambda f: setattr(f.method, "code", "unknown"),
            lambda f: setattr(f.provider, "payment_method_ids", legacy.Records())):
            with self.subTest(mutate=mutate):
                f = fixture(); p = payload(f); mutate(f)
                with self.assertRaisesRegex(legacy.UserError, "PROVIDER_CHANGED"):
                    execute(f, p)
                self.assertEqual(f.creates, 0)

    def test_pending_draft_authorized_paid_payment_blocks_create(self):
        for state in ("draft", "pending", "authorized", "done"):
            f = fixture(); p = payload(f)
            f.order.transaction_ids.append(legacy.Record(500, state=state))
            with self.assertRaisesRegex(legacy.UserError, "PAYMENT_STARTED"):
                execute(f, p)
            self.assertEqual(f.creates, 0)

    def test_cancelled_and_failed_other_attempts_do_not_block(self):
        f = fixture()
        f.order.transaction_ids.extend([legacy.Record(501, state="cancel"), legacy.Record(502, state="error")])
        self.assertTrue(execute(f)["prepared"])
        self.assertEqual(f.creates, 1)

    def test_changed_values_with_same_timestamp_rejected(self):
        for mutate in (lambda f: setattr(f.order.order_line[0], "price_unit", 26),
            lambda f: setattr(f.order.partner_shipping_id, "street", "Changed"),
            lambda f: setattr(f.order, "amount_total", 60)):
            f = fixture(); p = payload(f); mutate(f)
            with self.assertRaisesRegex(legacy.UserError, "CHANGED"):
                execute(f, p)
            self.assertEqual(f.creates, 0)

    def test_scope_customer_and_invoice_partner_rejected(self):
        for mutate in (lambda f: setattr(f.order, "company_id", legacy.Record(3)), lambda f: setattr(f.order, "website_id", legacy.Record(3)),
            lambda f: setattr(f.order, "partner_invoice_id", legacy.Record(999)), lambda f: setattr(f.order, "x_tngo_merchandise_test_order", False),
            lambda f: setattr(f.order.partner_id, "active", False), lambda f: setattr(f.order.partner_shipping_id, "parent_id", legacy.Record(999))):
            f = fixture(); p = payload(f); mutate(f)
            with self.assertRaisesRegex(legacy.UserError, "ORDER_CHANGED"):
                execute(f, p)
            self.assertEqual(f.creates, 0)

    def test_private_access_and_scope(self):
        f = fixture(); f.admin = False
        with self.assertRaisesRegex(legacy.UserError, "ACCESS_DENIED"):
            execute(f)
        for context in ({"allowed_company_ids": [3]}, {"website_id": True}, {"active_model": "res.partner"}, {"active_ids": [200, 201]}):
            with self.assertRaisesRegex(legacy.UserError, "INVALID_CHECKOUT"):
                execute(fixture(), context=context)

    def test_physical_requires_latest_delivery_receipt(self):
        f = fixture(physical=True)
        self.assertTrue(execute(f)["prepared"])
        f = fixture(physical=True); p = payload(f)
        f.order.x_tngo_delivery_confirmation["requestSha256"] = "b" * 64
        with self.assertRaisesRegex(legacy.UserError, "DELIVERY_CHANGED"):
            execute(f, p)
        f = fixture(); f.order.order_line[0].product_id.type = "consu"
        with self.assertRaisesRegex(legacy.UserError, "DELIVERY_CHANGED"):
            execute(f)

    def test_changed_reviewed_carrier_price_or_address_rejects_even_with_new_snapshot(self):
        for mutate in (lambda f: setattr(f.carrier, "active", False),
            lambda f: setattr(f.carrier, "website_id", legacy.Record(3)),
            lambda f: setattr(f.order.order_line[-1], "price_unit", 9),
            lambda f: setattr(f.order.partner_shipping_id, "street", "Unrated address")):
            f = fixture(physical=True)
            mutate(f)
            with self.assertRaisesRegex(legacy.UserError, "DELIVERY_CHANGED"):
                execute(f, payload(f))
            self.assertEqual(f.creates, 0)

    def test_lock_contention_prevents_transaction_creation(self):
        f = fixture(); f.lock_failure = f.order.id
        with self.assertRaisesRegex(legacy.UserError, "LOCK_CONTENDED"):
            execute(f)
        self.assertEqual(f.creates, 0)

    def test_receipt_write_failure_rolls_back_created_transaction(self):
        f = fixture(); f.fail_receipt = True
        with self.assertRaisesRegex(legacy.UserError, "RECEIPT_FAILURE"):
            execute(f)
        self.assertFalse(f.order.transaction_ids)
        self.assertFalse(f.order.x_tngo_checkout_preparation)

    def test_post_create_native_mismatch_rolls_back(self):
        f = fixture(); f.on_create = lambda tx: setattr(tx, "is_live", True)
        with self.assertRaisesRegex(legacy.UserError, "TRANSACTION_CHANGED"):
            execute(f)
        self.assertFalse(f.order.transaction_ids)
        self.assertFalse(f.order.x_tngo_checkout_preparation)

    def test_changed_request_or_corrupt_receipt_cannot_repeat(self):
        for mutate in (lambda f, p: p["expected"].update(totalMinor=5500),
            lambda f, p: f.order.x_tngo_checkout_preparation["result"].update(transactionId=999),
            lambda f, p: f.order.x_tngo_checkout_preparation["result"].update(prepared=False),
            lambda f, p: setattr(f.order.transaction_ids[0], "state", "cancel")):
            f = fixture(); p = payload(f); execute(f, p); mutate(f, p)
            with self.assertRaises(legacy.UserError):
                execute(f, p)
            self.assertEqual(f.creates, 1)

    def test_delivery_action_rejects_after_checkout_preparation(self):
        f = fixture(physical=True)
        execute(f)
        with self.assertRaisesRegex(legacy.UserError, "PAYMENT_STARTED"):
            delivery.execute(f)
        self.assertEqual(f.confirms, 1)

if __name__ == "__main__":
    unittest.main(verbosity=2)
