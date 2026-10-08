"""Real Odoo/PostgreSQL acceptance using only transaction-scoped synthetic data."""
import copy
from unittest.mock import patch

from odoo import Command
from odoo.exceptions import AccessError, UserError
from odoo.tests import TransactionCase, tagged

from ..models.delivery_guard import address_fingerprint, order_fingerprint, revision, validate_expected


@tagged("post_install", "-at_install")
class TestNativeDeliveryGuard(TransactionCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.company = cls.env["res.company"].browse(1)
        cls.website = cls.env["website"].browse(1)
        cls.currency = cls.env.ref("base.USD")
        cls.company.currency_id = cls.currency
        cls.website.company_id = cls.company
        cls.pricelist = cls.env["product.pricelist"].create({
            "name": "TNGo isolated test price list", "currency_id": cls.currency.id,
            "company_id": cls.company.id,
        })
        cls.partner = cls.env["res.partner"].create({
            "name": "TNGo synthetic test account", "company_id": 1,
        })
        cls.address = cls.env["res.partner"].create({
            "name": "TNGo synthetic delivery", "parent_id": cls.partner.id,
            "company_id": 1, "type": "delivery", "street": "12 Test Way",
            "city": "Test City", "zip": "10001", "country_id": cls.env.ref("base.us").id,
        })
        cls.product = cls.env["product.product"].create({
            "name": "TNGo synthetic merchandise", "type": "consu", "list_price": 25,
            "company_id": 1, "taxes_id": [Command.clear()],
        })
        cls.delivery_product = cls.env["product.product"].create({
            "name": "TNGo synthetic delivery product", "type": "service",
            "company_id": 1, "taxes_id": [Command.clear()],
        })
        cls.carrier = cls.env["delivery.carrier"].create({
            "name": "TNGo isolated fixed carrier", "delivery_type": "fixed",
            "fixed_price": 5, "product_id": cls.delivery_product.id,
            "company_id": 1, "website_id": 1, "website_published": True,
        })

    def setUp(self):
        super().setUp()
        self.order = self.env["sale.order"].create({
            "company_id": 1, "website_id": 1, "partner_id": self.partner.id,
            "partner_shipping_id": self.address.id, "partner_invoice_id": self.partner.id,
            "pricelist_id": self.pricelist.id,
            "client_order_ref": "tngo:merchandise:merch_" + "a" * 64,
            "tngo_merchandise_test_order": True,
            "order_line": [Command.create({
                "product_id": self.product.id, "product_uom_qty": 2, "price_unit": 25,
                "tax_ids": [Command.clear()],
            })],
        })
        self.wizard = self.env["choose.delivery.carrier"].create({
            "order_id": self.order.id, "carrier_id": self.carrier.id,
        })
        self.wizard.update_price()
        self.env.flush_all()

    def expected(self, version=3, previous=None):
        result = {
            "wizardId": self.wizard.id, "nativeOrderId": self.order.id,
            "partnerId": self.partner.id, "shippingPartnerId": self.address.id,
            "carrierId": self.carrier.id, "carrierRevision": revision(self.carrier.write_date),
            "orderRevision": revision(self.order.write_date),
            "addressRevision": revision(self.address.write_date),
            "wizardRevision": revision(self.wizard.write_date),
            "orderFingerprint": order_fingerprint(self.order),
            "addressFingerprint": address_fingerprint(self.address),
            "deliveryPriceMinor": round(self.wizard.delivery_price * 100),
            "currency": "USD", "companyId": 1, "websiteId": 1, "mode": "test",
            "operationKey": "tngo:merchandise:shipping:merch_" + "a" * 64 + ":" + str(version),
        }
        if previous:
            result["previousConfirmation"] = {key: previous[key] for key in ("operationKey", "requestSha256")}
        return result

    def test_native_apply_exact_replay_and_preserved_history(self):
        expected = self.expected()
        result = self.wizard.tngo_confirm_delivery(expected)
        self.assertTrue(result["applied"])
        self.assertEqual(self.order.amount_total, 55)
        self.assertEqual(len(self.order.order_line.filtered("is_delivery")), 1)
        self.assertEqual(self.order.tngo_delivery_confirmation["requestSha256"], validate_expected(expected))
        self.assertEqual(self.wizard.tngo_confirm_delivery(expected), result)
        prior = copy.deepcopy(self.order.tngo_delivery_confirmation)
        self.address.street = "34 Changed Test Way"
        self.carrier.fixed_price = 7
        self.wizard.update_price()
        self.env.flush_all()
        renewed = self.expected(version=7, previous=prior)
        self.assertTrue(self.wizard.tngo_confirm_delivery(renewed)["applied"])
        self.assertEqual(self.order.amount_total, 57)
        self.assertEqual(len(self.order.order_line.filtered("is_delivery")), 1)
        self.assertEqual(self.order.tngo_delivery_confirmation["history"], [prior])
        with self.assertRaisesRegex(UserError, "IDEMPOTENCY_CONFLICT"):
            self.wizard.tngo_confirm_delivery(expected)

    def test_native_same_second_address_changes_reject(self):
        expected = self.expected()
        self.address.street = "Unreviewed change"
        result = self.wizard.tngo_confirm_delivery(expected)
        self.assertFalse(result["applied"])
        self.assertFalse(self.order.tngo_delivery_confirmation)
        self.assertFalse(self.order.order_line.filtered("is_delivery"))

    def test_native_same_second_order_contents_change_reject(self):
        expected = self.expected()
        self.order.order_line.price_unit = 26
        result = self.wizard.tngo_confirm_delivery(expected)
        self.assertFalse(result["applied"])
        self.assertFalse(self.order.tngo_delivery_confirmation)
        self.assertFalse(self.order.order_line.filtered("is_delivery"))

    def test_native_rate_change_rolls_back_before_apply(self):
        expected = self.expected()
        self.carrier.fixed_price = 9
        result = self.wizard.tngo_confirm_delivery(expected)
        self.assertFalse(result["applied"])
        self.assertFalse(self.order.order_line.filtered("is_delivery"))
        self.assertFalse(self.order.tngo_delivery_confirmation)

    def test_native_post_button_rejection_rolls_back_delivery_and_receipt(self):
        expected = self.expected()
        original = type(self.wizard).button_confirm

        def rejected(record):
            original(record)
            raise UserError("NATIVE_DELIVERY_SELECTION_CHANGED")

        with patch.object(type(self.wizard), "button_confirm", rejected):
            result = self.wizard.tngo_confirm_delivery(expected)
        self.assertFalse(result["applied"])
        self.assertEqual(self.order.amount_total, 50)
        self.assertFalse(self.order.order_line.filtered("is_delivery"))
        self.assertFalse(self.order.tngo_delivery_confirmation)

    def test_native_non_admin_cannot_apply(self):
        with self.assertRaises(AccessError):
            self.wizard.with_user(self.env.ref("base.public_user")).tngo_confirm_delivery(self.expected())

    def test_native_foreign_request_and_missing_test_marker_reject(self):
        expected = self.expected()
        expected["partnerId"] += 100000
        self.assertFalse(self.wizard.tngo_confirm_delivery(expected)["applied"])
        self.order.tngo_merchandise_test_order = False
        self.assertFalse(self.wizard.tngo_confirm_delivery(self.expected())["applied"])

    def test_native_draft_payment_prevents_delivery_change(self):
        method = self.env["payment.method"].with_context(active_test=False).search([("code", "=", "card")], limit=1)
        self.assertTrue(method)
        provider = self.env["payment.provider"].create({
            "name": "TNGo isolated inactive provider", "code": "none", "company_id": 1,
            "payment_method_ids": [Command.set(method.ids)],
        })
        self.env["payment.transaction"].create({
            "provider_id": provider.id, "payment_method_id": method.id, "reference": "TNGo-isolated-payment-guard",
            "amount": 50, "currency_id": self.currency.id, "partner_id": self.partner.id,
            "operation": "online_redirect", "state": "draft",
            "sale_order_ids": [Command.set(self.order.ids)],
        })
        result = self.wizard.tngo_confirm_delivery(self.expected())
        self.assertFalse(result["applied"])
        self.assertEqual(result["code"], "NATIVE_DELIVERY_PAYMENT_STARTED")
        self.assertFalse(self.order.order_line.filtered("is_delivery"))
