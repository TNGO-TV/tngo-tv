"""Executes the XML action text against the existing isolated shipping fixture.
This tests source behavior/rollback contracts, not Online installation or native row locks.
"""
import ast
import copy
import dis
import importlib.util
import json
import sys
import _strptime
import math
import time
sys.dont_write_bytecode = True
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("delivery_fixture", ROOT / "tests/odoo_merchandise_delivery_guard_test.py")
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
MODULE = ROOT / "integrations/odoo/online/tngo_merchandise_delivery_online"
ACTION = ET.parse(MODULE / "actions/confirm_delivery.xml").find(".//field[@name='code']").text.strip()

def attach(f):
    def lock(row):
        f.locks.append((getattr(row, "kind", "record"), getattr(row, "id", None)))
        if getattr(row, "id", None) == f.lock_failure:
            raise legacy.UserError("NATIVE_LOCK_CONTENDED")
    legacy.Record.lock_for_update = lock
    legacy.Record.__len__ = lambda row: 1 if row else 0
    legacy.Record.write = lambda row, values: row.__dict__.update(copy.deepcopy(values))
    legacy.Records.lock_for_update = lambda rows: [lock(row) for row in rows]
    legacy.Wizard.lock_for_update = lock
    legacy.Wizard.__len__ = lambda row: 1
    legacy.Record.__eq__ = lambda a, b: isinstance(b, legacy.Record) and a.id == b.id
    # The fixture record class emulates identity by record id, as Odoo does.
    f.order.x_tngo_merchandise_test_order = True
    f.order.x_tngo_delivery_confirmation = False
    f.order.kind = "order"
    f.wizard.kind = "wizard"
    f.locks = []
    f.lock_failure = None

def snapshot_order(f):
    o = f.order
    return [o.id, o.company_id.id, o.website_id.id, o.partner_id.id, o.partner_shipping_id.id,
        o.client_order_ref, o.state, o.currency_id.name,
        legacy.guard.minor_units(o.amount_untaxed), legacy.guard.minor_units(o.amount_tax),
        legacy.guard.minor_units(o.amount_total), legacy.guard.revision(o.write_date),
        [[line.id, o.id, line.product_id.id, int(line.product_uom_qty),
          legacy.guard.minor_units(line.price_unit), legacy.guard.minor_units(line.price_subtotal),
          legacy.guard.minor_units(line.price_tax), legacy.guard.minor_units(line.price_total),
          bool(line.is_delivery)] for line in o.order_line.sorted("id")]]

def snapshot_address(f):
    a = f.order.partner_shipping_id
    return [a.id, a.company_id.id or None, a.parent_id.id or None, a.active, a.name, a.street,
        a.street2 or "", a.city, a.zip, a.country_id.id, a.state_id.id or None, legacy.guard.revision(a.write_date)]

def payload(f, expected=None):
    expected = copy.deepcopy(expected or f.expected)
    return dict(expected=expected, requestSha256=legacy.guard.validate_expected(expected),
        orderSnapshot=snapshot_order(f), addressSnapshot=snapshot_address(f))

class Environment:
    def __init__(self, f, request, context=None):
        self.context = dict(allowed_company_ids=[1], website_id=1, active_model="choose.delivery.carrier", active_id=f.wizard.id, active_ids=[f.wizard.id], tngo_delivery=request)
        self.context.update(context or {})
        self.user = SimpleNamespace(has_group=lambda group: f.admin and group == "base.group_system")
        self.f = f
    def __getitem__(self, name):
        f = self.f
        rows = {"sale.order": [f.order], "res.partner": [f.order.partner_id, f.order.partner_shipping_id],
            "delivery.carrier": [f.carrier]}
        if name not in rows:
            raise AssertionError("Unapproved model: " + name)
        def browse(ids):
            if isinstance(ids, int):
                return next((row for row in rows[name] if row.id == ids), legacy.Record())
            result = legacy.Records(row for row in rows[name] if row.id in ids)
            result.exists = lambda: result
            return result
        return SimpleNamespace(browse=browse)

def native_import(name, globals=None, locals=None, fromlist=None, level=-1):
    # Match upstream safe_eval's CPython datetime import shim; action imports remain forbidden.
    if name not in sys.modules:
        raise ImportError('Module must already be loaded')

def execute(f, request=None, context=None):
    env = Environment(f, request or payload(f), context)
    scope = {"__builtins__": {name: getattr(__builtins__, name) if not isinstance(__builtins__, dict) else __builtins__[name] for name in ["isinstance", "int", "bool", "float", "str", "round", "abs", "dict", "list", "tuple", "set", "all", "any", "len", "sorted"]}, "env": env, "user": env.user, "record": f.wizard, "records": legacy.Records([f.wizard]),
        "UserError": legacy.UserError}
    scope["__builtins__"]["__import__"] = native_import
    with f.wizard.env.cr.savepoint():
        exec(compile(ACTION, "online-confirm_delivery.xml", "exec"), scope)
    return scope["action"]

class OnlineActionTests(unittest.TestCase):
    def fixture(self):
        f = legacy.Fixture()
        attach(f)
        return f

    def test_data_module_has_no_python_logic_public_endpoint_or_new_memberships(self):
        files = list(MODULE.rglob("*.py"))
        self.assertEqual({p.name for p in files}, {"__init__.py", "__manifest__.py"})
        self.assertEqual((MODULE / "__init__.py").read_text(), "")
        manifest = ast.literal_eval((MODULE / "__manifest__.py").read_text())
        self.assertEqual(manifest["depends"], ["delivery", "website_sale"])
        action = ET.parse(MODULE / "actions/confirm_delivery.xml")
        self.assertEqual(len(action.findall(".//record")), 1)
        self.assertEqual(action.find(".//field[@name='group_ids']").attrib["eval"], "[(6, 0, [ref('base.group_system')])]")
        self.assertIsNone(action.find(".//field[@name='website_published']"))
        self.assertIsNone(action.find(".//field[@name='binding_model_id']"))
        fields = ET.parse(MODULE / "models/order_fields.xml")
        self.assertEqual(len(fields.findall(".//record")), 2)
        for field in fields.findall(".//record"):
            self.assertEqual(field.attrib["model"], "ir.model.fields")
            self.assertEqual(field.find("field[@name='copied']").attrib["eval"], "False")
            self.assertIn("base.group_system", field.find("field[@name='groups']").attrib["eval"])

    def test_source_uses_no_imports_raw_sql_sudo_or_forbidden_attribute_assignment(self):
        tree = ast.parse(ACTION)
        self.assertFalse(any(isinstance(node, (ast.Import, ast.ImportFrom)) for node in ast.walk(tree)))
        for node in ast.walk(tree):
            if isinstance(node, ast.Attribute):
                self.assertNotIn(node.attr, {"sudo", "cr", "execute", "__class__", "__globals__"})
                self.assertNotIsInstance(node.ctx, (ast.Store, ast.Del))
        def inspect_code(code):
            self.assertFalse({i.opname for i in dis.get_instructions(code)} & {"IMPORT_NAME", "IMPORT_FROM", "STORE_ATTR", "DELETE_ATTR"})
            for item in code.co_consts:
                if isinstance(item, type(code)):
                    inspect_code(item)
        inspect_code(compile(ACTION, "online.xml", "exec"))

    def test_apply_exact_replay_and_order_first_lock(self):
        f = self.fixture()
        p = payload(f)
        result = execute(f, p)
        self.assertTrue(result["applied"])
        self.assertEqual(f.locks[:2], [("order", 200), ("wizard", 900)])
        self.assertEqual(f.order.x_tngo_delivery_confirmation["request"], p)
        self.assertEqual(execute(f, p), result)
        self.assertEqual(f.confirms, 1)

    def test_same_second_address_and_line_change_reject_before_mutation(self):
        for change in [lambda f: setattr(f.order.partner_shipping_id, "street", "New"),
                       lambda f: setattr(f.order.order_line[0], "price_unit", 26)]:
            f = self.fixture()
            p = payload(f)
            change(f)
            with self.assertRaisesRegex(legacy.UserError, "RATE_CHANGED"):
                execute(f, p)
            self.assertEqual(f.confirms, 0)
            self.assertFalse(f.order.x_tngo_delivery_confirmation)

    def test_foreign_principal_company_site_partner_order_or_missing_marker(self):
        changes = [lambda f: setattr(f, "admin", False),
            lambda f: setattr(f.order, "company_id", legacy.Record(3)),
            lambda f: setattr(f.order, "website_id", legacy.Record(3)),
            lambda f: setattr(f.order, "partner_id", legacy.Record(555)),
            lambda f: setattr(f.order, "client_order_ref", "unapproved"),
            lambda f: setattr(f.order, "x_tngo_merchandise_test_order", False),
            lambda f: setattr(f.order.currency_id, "name", "ZAR")]
        for change in changes:
            f = self.fixture();p = payload(f);change(f)
            with self.assertRaises(legacy.UserError):execute(f, p)
            self.assertEqual(f.confirms, 0)
        for ctx in [{"allowed_company_ids": [1, 3]}, {"website_id": 3}, {"active_model": "sale.order"}, {"active_id": 999}, {"active_ids": [900, 999]}, {"allowed_company_ids": [True]}, {"website_id": True}]:
            f = self.fixture()
            with self.assertRaises(legacy.UserError):execute(f, context=ctx)
            self.assertEqual(f.confirms, 0)

    def test_native_payment_and_all_lock_contention_reject(self):
        f = self.fixture()
        f.order.transaction_ids.append(legacy.Record(301, state="draft"))
        with self.assertRaisesRegex(legacy.UserError, "PAYMENT_STARTED"):execute(f)
        for record_id in [200, 900, 201, 101, 102, 88]:
            f = self.fixture();f.lock_failure = record_id
            with self.assertRaisesRegex(legacy.UserError, "LOCK_CONTENDED"):execute(f)
            self.assertEqual(f.confirms, 0)

    def test_native_rate_and_post_confirm_failure_roll_back(self):
        for rate, fail in [(7, False), (5, True)]:
            f = self.fixture();p = payload(f);f.rate = rate;f.fail_after_button = fail
            with self.assertRaises(legacy.UserError):execute(f, p)
            self.assertFalse(f.order.x_tngo_delivery_confirmation)
            self.assertEqual(len(f.order.order_line), 1)
            self.assertEqual(f.order.write_date, f.now)
            self.assertEqual(f.wizard.delivery_price, 5)

    def test_reviewed_reselection_preserves_receipt_history(self):
        f = self.fixture();p = payload(f)
        execute(f, p);receipt = copy.deepcopy(f.order.x_tngo_delivery_confirmation)
        f.order.partner_shipping_id.street = "New reviewed address"
        f.rate = 7
        expected = dict(f.expected, operationKey=f.expected["operationKey"][:-1]+"7",
            previousConfirmation={key: receipt[key] for key in ("operationKey", "requestSha256")},
            orderRevision=legacy.guard.revision(f.order.write_date), wizardRevision=legacy.guard.revision(f.wizard.write_date),
            orderFingerprint=legacy.guard.order_fingerprint(f.order), addressFingerprint=legacy.guard.address_fingerprint(f.order.partner_shipping_id),
            deliveryPriceMinor=700)
        p2 = payload(f, expected)
        self.assertTrue(execute(f, p2)["applied"])
        self.assertEqual(f.order.x_tngo_delivery_confirmation["history"], [receipt])
        self.assertEqual(f.confirms, 2)
        self.assertTrue(execute(f, p2)["applied"])
        self.assertEqual(f.confirms, 2)
        with self.assertRaisesRegex(legacy.UserError, "IDEMPOTENCY_CONFLICT"):execute(f, p)

    def test_receipt_request_corruption_and_reselection_rollback(self):
        for corruption in ["requestSha256", "request", "result", "history"]:
            f = self.fixture();p = payload(f);execute(f, p)
            f.order.x_tngo_delivery_confirmation[corruption] = "invalid"
            with self.assertRaisesRegex(legacy.UserError, "IDEMPOTENCY_CONFLICT"):execute(f, p)
            self.assertEqual(f.confirms, 1)
        f = self.fixture();p = payload(f);execute(f, p)
        receipt = copy.deepcopy(f.order.x_tngo_delivery_confirmation)
        next_expected = dict(f.expected, operationKey=f.expected["operationKey"][:-1]+"7",
            previousConfirmation={key: receipt[key] for key in ("operationKey", "requestSha256")},
            orderRevision=legacy.guard.revision(f.order.write_date), wizardRevision=legacy.guard.revision(f.wizard.write_date),
            orderFingerprint=legacy.guard.order_fingerprint(f.order))
        f.fail_after_button = True
        with self.assertRaises(legacy.UserError):execute(f, payload(f, next_expected))
        self.assertEqual(f.order.x_tngo_delivery_confirmation, receipt)

    def test_replay_full_payload_and_current_carrier_are_required(self):
        f = self.fixture();p = payload(f);execute(f, p)
        changed = copy.deepcopy(p);changed["orderSnapshot"][8] += 1
        with self.assertRaisesRegex(legacy.UserError, "IDEMPOTENCY_CONFLICT"):execute(f, changed)
        f.carrier.website_published = False
        with self.assertRaisesRegex(legacy.UserError, "RATE_CHANGED"):execute(f, p)
        self.assertEqual(f.confirms, 1)


    def test_malformed_payload_and_boolean_scope_are_not_native_requests(self):
        changes = [
            lambda p: p.update(unknown=True),
            lambda p: p["expected"].update(companyId=True),
            lambda p: p["expected"].update(wizardId=True),
            lambda p: p["expected"].update(deliveryPriceMinor=True),
            lambda p: p.update(requestSha256="bad"),
            lambda p: p.update(addressSnapshot=[]),
            lambda p: p["expected"].update(operationKey="tngo:merchandise:shipping:merch_"+"a"*64+":03"),
        ]
        for change in changes:
            f = self.fixture();p = payload(f);change(p)
            with self.assertRaises(legacy.UserError):execute(f, p)
            self.assertEqual(f.confirms, 0)

    def test_receipt_write_failure_rolls_back_delivery_and_prior_receipt(self):
        f = self.fixture();p = payload(f)
        def fail_write(values):
            f.order.__dict__.update(copy.deepcopy(values))
            raise legacy.UserError("RECEIPT_WRITE_FAILED")
        f.order.write = fail_write
        with self.assertRaisesRegex(legacy.UserError, "RECEIPT_WRITE_FAILED"):execute(f, p)
        self.assertFalse(f.order.x_tngo_delivery_confirmation)
        self.assertEqual(len(f.order.order_line), 1)
        self.assertEqual(f.order.write_date, f.now)


    def test_native_confirmation_scope_drift_rolls_back_before_receipt(self):
        changes = {
            "partner": lambda f: setattr(f.order, "partner_id", legacy.Record(555)),
            "shipping": lambda f: setattr(f.order, "partner_shipping_id", legacy.Record(555)),
            "company": lambda f: setattr(f.order, "company_id", legacy.Record(3)),
            "website": lambda f: setattr(f.order, "website_id", legacy.Record(3)),
            "currency": lambda f: setattr(f.order, "currency_id", legacy.Record(4, name="ZAR")),
            "state": lambda f: setattr(f.order, "state", "sale"),
            "draft_to_sent": lambda f: setattr(f.order, "state", "sent"),
            "marker": lambda f: setattr(f.order, "x_tngo_merchandise_test_order", False),
            "reference": lambda f: setattr(f.order, "client_order_ref", "unapproved"),
            "payment": lambda f: setattr(f.order, "transaction_ids", legacy.Records([legacy.Record(333, state="draft")])),
            "wizard_order": lambda f: setattr(f.wizard, "order_id", legacy.Record(444)),
            "wizard_partner": lambda f: setattr(f.wizard, "partner_id", legacy.Record(555)),
            "wizard_company": lambda f: setattr(f.wizard, "company_id", legacy.Record(3)),
            "wizard_carrier": lambda f: setattr(f.wizard, "carrier_id", legacy.Record(99)),
            "wizard_currency": lambda f: setattr(f.wizard, "currency_id", legacy.Record(9)),
            "carrier_available": lambda f: setattr(f.wizard, "available_carrier_ids", legacy.Records()),
        }
        for label, change in changes.items():
            with self.subTest(label=label):
                f = self.fixture()
                request = payload(f)
                before = (f.order.partner_id, f.order.company_id, f.order.website_id, f.order.currency_id, f.order.state)
                original = f.wizard.button_confirm
                def changed():
                    original()
                    change(f)
                f.wizard.button_confirm = changed
                with self.assertRaises(legacy.UserError):
                    execute(f, request)
                self.assertFalse(f.order.x_tngo_delivery_confirmation)
                self.assertEqual(len(f.order.order_line), 1)
                self.assertEqual(f.order.write_date, f.now)
                self.assertEqual((f.order.partner_id, f.order.company_id, f.order.website_id, f.order.currency_id, f.order.state), before)

if __name__ == "__main__":
    unittest.main()
