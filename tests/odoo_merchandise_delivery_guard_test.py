"""Executes the actual addon methods against an isolated ORM-shaped harness.
This does not claim a real Odoo/PostgreSQL installation or lock acceptance.
"""
import copy
import importlib.util
import json
import sys
import types
import unittest
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

class UserError(Exception):
    pass
class AccessError(Exception):
    pass
class Fields:
    Boolean = Json = staticmethod(lambda **kwargs: None)
    class Datetime:
        to_string = staticmethod(lambda value: value.strftime("%Y-%m-%d %H:%M:%S"))
odoo = types.ModuleType("odoo")
odoo.fields = Fields
odoo.models = types.SimpleNamespace(Model=object, TransientModel=object)
errors = types.ModuleType("odoo.exceptions")
errors.UserError = UserError
errors.AccessError = AccessError
sys.modules["odoo"] = odoo
sys.modules["odoo.exceptions"] = errors
path = Path(__file__).resolve().parents[1] / "integrations/odoo/addons/tngo_merchandise_delivery/models/delivery_guard.py"
spec = importlib.util.spec_from_file_location("native_guard", path)
guard = importlib.util.module_from_spec(spec)
sys.dont_write_bytecode = True
spec.loader.exec_module(guard)

class Record:
    def __init__(self, id=False, **values):
        self.id = id
        self.__dict__.update(values)
    def invalidate_recordset(self):
        pass
    def check_access(self, permission):
        assert permission == "write"
    def exists(self):
        return self
    def __bool__(self):
        return bool(self.id)

class Records(list):
    def filtered(self, predicate):
        return Records(row for row in self if (getattr(row, predicate) if isinstance(predicate, str) else predicate(row)))
    def sorted(self, field):
        return Records(sorted(self, key=lambda row: getattr(row, field)))
    @property
    def ids(self):
        return [row.id for row in self]
    def invalidate_recordset(self):
        pass
    def __getattr__(self, name):
        if len(self) == 1:
            return getattr(self[0], name)
        raise AttributeError(name)

class Cursor:
    def __init__(self, fixture):
        self.fixture = fixture
        self.locks = []
    def execute(self, statement, args):
        assert "FOR UPDATE" in statement
        assert "%s" in statement
        self.locks.append((statement, args))
    @contextmanager
    def savepoint(self):
        fixture = self.fixture
        order_values = dict(fixture.order.__dict__)
        order_values["order_line"] = Records(fixture.order.order_line)
        wizard_values = dict(fixture.wizard.__dict__)
        try:
            yield
        except Exception:
            fixture.order.__dict__.clear()
            fixture.order.__dict__.update(order_values)
            fixture.wizard.__dict__.clear()
            fixture.wizard.__dict__.update(wizard_values)
            raise

class Environment:
    def __init__(self, fixture):
        self.fixture = fixture
        self.cr = Cursor(fixture)
        self.user = types.SimpleNamespace(has_group=lambda group: fixture.admin and group == "base.group_system")
    def __getitem__(self, name):
        fixture = self.fixture
        data = {"sale.order": fixture.order, "delivery.carrier": fixture.carrier}
        return types.SimpleNamespace(browse=lambda id: data[name] if data[name].id == id else Record())

class Wizard(guard.ChooseDeliveryCarrier):
    def __init__(self, fixture):
        self.fixture = fixture
        self.id = 900
        self.order_id = fixture.order
        self.partner_id = fixture.order.partner_id
        self.carrier_id = fixture.carrier
        self.company_id = fixture.order.company_id
        self.currency_id = fixture.order.currency_id
        self.available_carrier_ids = Records([fixture.carrier])
        self.write_date = fixture.now
        self.delivery_price = 5
    def ensure_one(self):
        return self
    def check_access(self, permission):
        assert permission == "write"
    def invalidate_recordset(self):
        pass
    def update_price(self):
        self.fixture.updates += 1
        self.delivery_price = self.fixture.rate
        self.write_date = datetime(2026, 10, 8, 0, 2)
    def button_confirm(self):
        self.fixture.confirms += 1
        order = self.order_id
        order.carrier_id = self.carrier_id
        order.order_line = Records(line for line in order.order_line if not line.is_delivery)
        order.order_line.append(Record(202, product_id=self.carrier_id.product_id, product_uom_qty=1, price_unit=self.delivery_price, price_subtotal=self.delivery_price, price_tax=0.4, price_total=self.delivery_price+0.4, is_delivery=True))
        order.write_date = datetime(2026, 10, 8, 0, 3)
        if self.fixture.fail_after_button:
            raise UserError("NATIVE_DELIVERY_SELECTION_CHANGED")

class Fixture:
    def __init__(self):
        self.now = datetime(2026, 10, 8)
        self.admin = True
        self.rate = 5
        self.updates = self.confirms = 0
        self.fail_after_button = False
        company, website, currency = Record(1), Record(1), Record(2, name="USD")
        partner = Record(101)
        address = Record(102, company_id=company, parent_id=partner, active=True, name="Fixture recipient", street="12 Test Way", street2=False, city="Test City", zip="10001", country_id=Record(1), state_id=Record(9), write_date=self.now)
        self.carrier = Record(88, product_id=Record(99), active=True, website_published=True, company_id=company, website_id=website, write_date=self.now)
        self.order = Record(200, company_id=company, website_id=website, partner_id=partner, partner_shipping_id=address, currency_id=currency, state="draft", client_order_ref="tngo:merchandise:merch_"+"a"*64, write_date=self.now, tngo_merchandise_test_order=True, tngo_delivery_confirmation=False, amount_untaxed=50, amount_tax=4, amount_total=54, transaction_ids=Records(), order_line=Records([Record(201, product_id=Record(11), product_uom_qty=2, price_unit=25, price_subtotal=50, price_tax=4, price_total=54, is_delivery=False)]))
        self.wizard = Wizard(self)
        self.wizard.env = Environment(self)
        self.expected = dict(wizardId=900, nativeOrderId=200, partnerId=101, shippingPartnerId=102, carrierId=88, carrierRevision=guard.revision(self.now), orderRevision=guard.revision(self.now), addressRevision=guard.revision(self.now), wizardRevision=guard.revision(self.now), orderFingerprint=guard.order_fingerprint(self.order), addressFingerprint=guard.address_fingerprint(address), deliveryPriceMinor=500, currency="USD", companyId=1, websiteId=1, operationKey="tngo:merchandise:shipping:merch_"+"a"*64+":3", mode="test")

class GuardTests(unittest.TestCase):
    def test_success_and_exact_replay(self):
        f = Fixture()
        result = f.wizard.tngo_confirm_delivery(f.expected)
        self.assertTrue(result["applied"])
        self.assertEqual(f.wizard.tngo_confirm_delivery(f.expected), result)
        self.assertEqual(f.confirms, 1)
        self.assertEqual(f.order.tngo_delivery_confirmation["requestSha256"], guard.validate_expected(f.expected))
        self.assertIn("sale_order", f.wizard.env.cr.locks[0][0])

    def test_reselection_preserves_previous_receipt_and_rejects_old_replay(self):
        f = Fixture()
        f.wizard.tngo_confirm_delivery(f.expected)
        previous = copy.deepcopy(f.order.tngo_delivery_confirmation)
        f.order.partner_shipping_id.street = "New reviewed address"
        f.rate = 7
        next_expected = dict(f.expected, operationKey=f.expected["operationKey"].removesuffix(":3")+":7",
            previousConfirmation={key: previous[key] for key in ("operationKey", "requestSha256")},
            orderRevision=guard.revision(f.order.write_date), wizardRevision=guard.revision(f.wizard.write_date),
            orderFingerprint=guard.order_fingerprint(f.order), addressFingerprint=guard.address_fingerprint(f.order.partner_shipping_id),
            deliveryPriceMinor=700)
        result = f.wizard.tngo_confirm_delivery(next_expected)
        self.assertTrue(result["applied"])
        self.assertEqual(f.confirms, 2)
        self.assertEqual(len(f.order.order_line.filtered("is_delivery")), 1)
        self.assertEqual(f.order.tngo_delivery_confirmation["history"], [previous])
        self.assertEqual(f.wizard.tngo_confirm_delivery(next_expected), result)
        self.assertEqual(f.confirms, 2)
        with self.assertRaisesRegex(UserError, "IDEMPOTENCY_CONFLICT"):
            f.wizard.tngo_confirm_delivery(f.expected)
        self.assertEqual(f.confirms, 2)

    def test_reselection_requires_exact_latest_receipt(self):
        for field in ("operationKey", "requestSha256"):
            f = Fixture()
            f.wizard.tngo_confirm_delivery(f.expected)
            previous = copy.deepcopy(f.order.tngo_delivery_confirmation)
            prior = {key: previous[key] for key in ("operationKey", "requestSha256")}
            prior[field] = prior[field].replace(":3", ":2") if field == "operationKey" else "b"*64
            expected = dict(f.expected, operationKey=f.expected["operationKey"].removesuffix(":3")+":7", previousConfirmation=prior)
            with self.assertRaisesRegex(UserError, "IDEMPOTENCY_CONFLICT"):
                f.wizard.tngo_confirm_delivery(expected)
            self.assertEqual(f.order.tngo_delivery_confirmation, previous)
            self.assertEqual(f.confirms, 1)

    def test_reselection_native_rollback_preserves_prior_receipt(self):
        f = Fixture()
        f.wizard.tngo_confirm_delivery(f.expected)
        previous = copy.deepcopy(f.order.tngo_delivery_confirmation)
        expected = dict(f.expected, operationKey=f.expected["operationKey"].removesuffix(":3")+":7",
            previousConfirmation={key: previous[key] for key in ("operationKey", "requestSha256")},
            orderRevision=guard.revision(f.order.write_date), wizardRevision=guard.revision(f.wizard.write_date),
            orderFingerprint=guard.order_fingerprint(f.order))
        f.fail_after_button = True
        result = f.wizard.tngo_confirm_delivery(expected)
        self.assertFalse(result["applied"])
        self.assertEqual(f.order.tngo_delivery_confirmation, previous)
        self.assertEqual(len(f.order.order_line.filtered("is_delivery")), 1)

    def test_draft_payment_also_blocks_delivery_change(self):
        f = Fixture()
        f.order.transaction_ids.append(Record(300, state="draft"))
        result = f.wizard.tngo_confirm_delivery(f.expected)
        self.assertEqual(result["code"], "NATIVE_DELIVERY_PAYMENT_STARTED")
        self.assertEqual(f.confirms, 0)

    def test_conflicting_operation_never_repeats(self):
        f = Fixture()
        f.wizard.tngo_confirm_delivery(f.expected)
        changed = dict(f.expected, operationKey=f.expected["operationKey"].removesuffix(":3")+":4")
        with self.assertRaisesRegex(UserError, "IDEMPOTENCY_CONFLICT"):
            f.wizard.tngo_confirm_delivery(changed)
        self.assertEqual(f.confirms, 1)

    def test_same_second_order_and_address_fingerprints(self):
        for change in (lambda f: setattr(f.order.partner_shipping_id, "street", "Changed"), lambda f: setattr(f.order.order_line[0], "price_unit", 26)):
            f = Fixture()
            change(f)
            result = f.wizard.tngo_confirm_delivery(f.expected)
            self.assertFalse(result["applied"])
            self.assertEqual(f.confirms, 0)

    def test_rate_changed_native_update_is_rolled_back(self):
        f = Fixture()
        f.rate = 7
        result = f.wizard.tngo_confirm_delivery(f.expected)
        self.assertFalse(result["applied"])
        self.assertEqual(result["code"], "NATIVE_DELIVERY_RATE_CHANGED")
        self.assertEqual(f.wizard.delivery_price, 5)
        self.assertEqual(f.confirms, 0)
        self.assertFalse(f.order.tngo_delivery_confirmation)

    def test_post_button_rejection_rolls_back_all_changes(self):
        f = Fixture()
        f.fail_after_button = True
        result = f.wizard.tngo_confirm_delivery(f.expected)
        self.assertFalse(result["applied"])
        self.assertEqual(len(f.order.order_line), 1)
        self.assertFalse(f.order.tngo_delivery_confirmation)
        self.assertEqual(f.order.write_date, f.now)

    def test_non_admin_rejected(self):
        f = Fixture()
        f.admin = False
        with self.assertRaises(AccessError):
            f.wizard.tngo_confirm_delivery(f.expected)
        self.assertEqual(f.confirms, 0)

    def test_marker_scope_and_operation_reference(self):
        changes = [
            lambda f: setattr(f.order, "tngo_merchandise_test_order", False),
            lambda f: setattr(f.order, "website_id", Record(2)),
            lambda f: setattr(f.order, "partner_shipping_id", Record(999)),
            lambda f: setattr(f.order, "client_order_ref", "tngo:merchandise:merch_"+"b"*64),
            lambda f: setattr(f.carrier, "website_published", False),
            lambda f: setattr(f.order.currency_id, "name", "ZAR"),
        ]
        for change in changes:
            f = Fixture()
            change(f)
            result = f.wizard.tngo_confirm_delivery(f.expected)
            self.assertFalse(result["applied"])
            self.assertEqual(f.confirms, 0)

    def test_payment_under_lock_rejected(self):
        f = Fixture()
        f.order.transaction_ids.append(Record(300, state="pending"))
        result = f.wizard.tngo_confirm_delivery(f.expected)
        self.assertEqual(result["code"], "NATIVE_DELIVERY_PAYMENT_STARTED")
        self.assertTrue(any("payment_transaction" in sql for sql, _ in f.wizard.env.cr.locks))
        self.assertEqual(f.confirms, 0)

    def test_exact_payload_rejects_unknown_keys_types_and_scope(self):
        f = Fixture()
        for changes in ({"deliveryPriceMinor": True}, {"mode": "live"}, {"companyId": 2}, {"deliveryPriceMinor": -1}, {"addressFingerprint": "invalid"}, {"price": 5}):
            with self.assertRaises(ValueError):
                guard.validate_expected(dict(f.expected, **changes))

    def test_canonical_cross_language_fingerprints(self):
        f = Fixture()
        # Values match the TS adapter's normalized primitive arrays; record labels
        # and serialization ordering cannot silently change the authority.
        address = [102, 1, 101, True, "Fixture recipient", "12 Test Way", "", "Test City", "10001", 1, 9, "2026-10-08T00:00:00.000Z"]
        self.assertEqual(guard.address_fingerprint(f.order.partner_shipping_id), guard.fingerprint(address))
        self.assertEqual(guard.minor_units("5.00"), 500)
        self.assertEqual(guard.minor_units("5.000000000000001"), 500)
        for value in ("NaN", "Infinity", "-1", "0.001"):
            with self.assertRaises(ValueError):
                guard.minor_units(value)

if __name__ == "__main__":
    unittest.main(verbosity=2)
