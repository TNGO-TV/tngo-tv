"""Atomic native test-delivery confirmation; installation is separate from TNGo source."""
import hashlib
import json
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from odoo import fields, models
from odoo.exceptions import AccessError, UserError

KEYS = {
    "wizardId", "nativeOrderId", "partnerId", "shippingPartnerId", "carrierId",
    "carrierRevision", "orderRevision", "addressRevision", "wizardRevision",
    "deliveryPriceMinor", "orderFingerprint", "addressFingerprint", "currency", "companyId", "websiteId", "operationKey", "mode",
}


def validate_expected(value):
    if not isinstance(value, dict) or set(value) not in (KEYS, KEYS | {"previousConfirmation"}):
        raise ValueError("INVALID_DELIVERY_REQUEST")
    for key in ("wizardId", "nativeOrderId", "partnerId", "shippingPartnerId", "carrierId", "companyId", "websiteId"):
        if type(value[key]) is not int or not 0 < value[key] <= 9007199254740991:
            raise ValueError("INVALID_DELIVERY_REQUEST")
    if type(value["deliveryPriceMinor"]) is not int or not 0 <= value["deliveryPriceMinor"] <= 9007199254740991:
        raise ValueError("INVALID_DELIVERY_REQUEST")
    if value["companyId"] != 1 or value["websiteId"] != 1 or value["currency"] != "USD" or value["mode"] != "test":
        raise ValueError("INVALID_DELIVERY_SCOPE")
    if not isinstance(value["operationKey"], str) or not re.fullmatch(r"tngo:merchandise:shipping:merch_[a-f0-9]{64}:[1-9][0-9]{0,9}", value["operationKey"]):
        raise ValueError("INVALID_DELIVERY_REQUEST")
    for key in ("carrierRevision", "orderRevision", "addressRevision", "wizardRevision"):
        if not isinstance(value[key], str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z", value[key]):
            raise ValueError("INVALID_DELIVERY_REQUEST")
    for key in ("orderFingerprint", "addressFingerprint"):
        if not isinstance(value[key], str) or not re.fullmatch(r"[a-f0-9]{64}", value[key]):
            raise ValueError("INVALID_DELIVERY_REQUEST")
    if "previousConfirmation" in value:
        prior = value["previousConfirmation"]
        if (
            not isinstance(prior, dict) or set(prior) != {"operationKey", "requestSha256"}
            or not isinstance(prior["operationKey"], str)
            or prior["operationKey"].rsplit(":", 1)[0] != value["operationKey"].rsplit(":", 1)[0]
            or not re.fullmatch(r"[1-9][0-9]{0,9}", prior["operationKey"].rsplit(":", 1)[-1])
            or not isinstance(prior["requestSha256"], str)
            or not re.fullmatch(r"[a-f0-9]{64}", prior["requestSha256"])
        ):
            raise ValueError("INVALID_DELIVERY_REQUEST")
    return fingerprint(value, sort_keys=True)


def fingerprint(value, sort_keys=False):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=sort_keys, separators=(",", ":")).encode()).hexdigest()


def minor_units(value):
    try:
        amount = Decimal(str(value)) * 100
    except InvalidOperation:
        raise ValueError("INVALID_DELIVERY_AMOUNT") from None
    if not amount.is_finite() or amount < 0:
        raise ValueError("INVALID_DELIVERY_AMOUNT")
    minor = amount.to_integral_value(rounding=ROUND_HALF_UP)
    # Match the TS adapter's tolerance for binary-float serialization noise;
    # this does not accept an actual fractional minor-unit native price.
    if abs(amount - minor) > Decimal("0.000001") or minor > 9007199254740991:
        raise ValueError("INVALID_DELIVERY_AMOUNT")
    return int(minor)


def revision(value):
    # Odoo's external datetime serialization uses second precision.
    return fields.Datetime.to_string(value).replace(" ", "T") + ".000Z"


def address_fingerprint(address):
    return fingerprint([
        address.id, address.company_id.id or None, address.parent_id.id or None,
        address.active, address.name, address.street, address.street2 or "",
        address.city, address.zip, address.country_id.id, address.state_id.id or None,
        revision(address.write_date),
    ])


def order_fingerprint(order):
    lines = []
    for line in order.order_line.sorted("id"):
        quantity = line.product_uom_qty
        if quantity != int(quantity) or quantity < 1:
            raise UserError("NATIVE_LINES_CHANGED")
        lines.append([
            line.id, order.id, line.product_id.id, int(quantity),
            minor_units(line.price_unit), minor_units(line.price_subtotal),
            minor_units(line.price_tax), minor_units(line.price_total), bool(line.is_delivery),
        ])
    return fingerprint([
        order.id, order.company_id.id, order.website_id.id, order.partner_id.id,
        order.partner_shipping_id.id, order.client_order_ref, order.state,
        order.currency_id.name, minor_units(order.amount_untaxed),
        minor_units(order.amount_tax), minor_units(order.amount_total),
        revision(order.write_date), lines,
    ])


class SaleOrder(models.Model):
    _inherit = "sale.order"

    tngo_merchandise_test_order = fields.Boolean(
        default=False, copy=False, groups="base.group_system",
        help="Explicitly marked by the configured TNGo test bridge; never enables payment or shipment.",
    )
    tngo_delivery_confirmation = fields.Json(
        readonly=True, copy=False, groups="base.group_system",
        help="Recorded guarded test-delivery operation and its exact request fingerprint.",
    )


class ChooseDeliveryCarrier(models.TransientModel):
    _inherit = "choose.delivery.carrier"

    def _tngo_assert_applied(self, order, expected):
        lines = order.order_line.filtered("is_delivery")
        if (
            order.carrier_id.id != expected["carrierId"] or len(lines) != 1
            or lines.product_id != order.carrier_id.product_id
            or lines.product_uom_qty != 1
            or minor_units(lines.price_unit) != expected["deliveryPriceMinor"]
            or address_fingerprint(order.partner_shipping_id) != expected["addressFingerprint"]
        ):
            raise UserError("NATIVE_DELIVERY_SELECTION_CHANGED")

    def tngo_confirm_delivery(self, expected):
        """JSON-2 entry point. A declared rejection is returned only after rollback."""
        try:
            with self.env.cr.savepoint():
                return self._tngo_confirm_delivery(expected)
        except UserError as error:
            code = str(error)
            if code not in {
                "NATIVE_DELIVERY_ORDER_CHANGED", "NATIVE_DELIVERY_RATE_CHANGED",
                "NATIVE_DELIVERY_PAYMENT_STARTED", "NATIVE_DELIVERY_SELECTION_CHANGED",
            } or not isinstance(expected, dict):
                raise
            return {
                "operationKey": expected.get("operationKey"),
                "nativeOrderId": expected.get("nativeOrderId"),
                "applied": False, "mode": "test", "code": code,
            }

    def _tngo_confirm_delivery(self, expected):
        """Every native mutation is within the public method's rollback boundary."""
        self.ensure_one()
        if not self.env.user.has_group("base.group_system"):
            raise AccessError("TNGo guarded delivery requires the configured administrator bridge.")
        try:
            fingerprint = validate_expected(expected)
        except ValueError as error:
            raise UserError(str(error)) from None
        if self.id != expected["wizardId"]:
            raise UserError("NATIVE_DELIVERY_RATE_CHANGED")
        order = self.env["sale.order"].browse(expected["nativeOrderId"]).exists()
        if not order:
            raise UserError("NATIVE_DELIVERY_ORDER_CHANGED")
        order.check_access("write")
        self.check_access("write")
        # Lock the order first: competing wizard requests for this order serialize.
        # All validation and native button_confirm effects share this transaction.
        self.env.cr.execute("SELECT id FROM sale_order WHERE id=%s FOR UPDATE", [order.id])
        self.env.cr.execute("SELECT id FROM choose_delivery_carrier WHERE id=%s FOR UPDATE", [self.id])
        self.env.cr.execute("SELECT id FROM sale_order_line WHERE order_id=%s ORDER BY id FOR UPDATE", [order.id])
        self.env.cr.execute("SELECT id FROM res_partner WHERE id IN %s ORDER BY id FOR UPDATE", [(expected["partnerId"], expected["shippingPartnerId"])])
        self.env.cr.execute("SELECT id FROM delivery_carrier WHERE id=%s FOR UPDATE", [expected["carrierId"]])
        transaction_ids = order.transaction_ids.ids
        if transaction_ids:
            self.env.cr.execute("SELECT id FROM payment_transaction WHERE id IN %s ORDER BY id FOR UPDATE", [tuple(transaction_ids)])
            order.transaction_ids.invalidate_recordset()
        order.order_line.invalidate_recordset()
        order.invalidate_recordset()
        self.invalidate_recordset()
        carrier = self.env["delivery.carrier"].browse(expected["carrierId"]).exists()
        carrier.invalidate_recordset()
        order.partner_shipping_id.invalidate_recordset()
        if (
            not carrier or not order.tngo_merchandise_test_order
            or order.company_id.id != 1 or order.website_id.id != 1
            or order.partner_id.id != expected["partnerId"]
            or order.partner_shipping_id.id != expected["shippingPartnerId"]
            or order.currency_id.name != "USD" or order.state not in ("draft", "sent")
            or not re.fullmatch(r"tngo:merchandise:merch_[a-f0-9]{64}", order.client_order_ref or "")
            or expected["operationKey"].split(":")[3] != (order.client_order_ref or "").split(":")[-1]
            or self.order_id != order or self.partner_id != order.partner_id
            or self.carrier_id != carrier or self.company_id != order.company_id
            or self.currency_id != order.currency_id
        ):
            raise UserError("NATIVE_DELIVERY_ORDER_CHANGED")
        if order.transaction_ids.filtered(lambda tx: tx.state not in ("cancel", "error")):
            raise UserError("NATIVE_DELIVERY_PAYMENT_STARTED")
        receipt = order.tngo_delivery_confirmation
        history = []
        if receipt:
            if not isinstance(receipt, dict):
                raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
            history = receipt.get("history", [])
            entries = history + [{key: value for key, value in receipt.items() if key != "history"}] if isinstance(history, list) else []
            if not entries or len(entries) > 100:
                raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
            seen = set()
            for entry in entries:
                if (
                    not isinstance(entry, dict) or set(entry) != {"operationKey", "requestSha256", "result"}
                    or not isinstance(entry["operationKey"], str)
                    or entry["operationKey"].rsplit(":", 1)[0] != expected["operationKey"].rsplit(":", 1)[0]
                    or not re.fullmatch(r"[1-9][0-9]{0,9}", entry["operationKey"].rsplit(":", 1)[-1])
                    or not isinstance(entry["requestSha256"], str)
                    or not re.fullmatch(r"[a-f0-9]{64}", entry["requestSha256"])
                    or entry["operationKey"] in seen
                    or entry["result"] != {"operationKey": entry["operationKey"], "nativeOrderId": order.id, "applied": True, "mode": "test"}
                ):
                    raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
                seen.add(entry["operationKey"])
            if receipt["operationKey"] == expected["operationKey"]:
                if receipt["requestSha256"] != fingerprint:
                    raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
                self._tngo_assert_applied(order, expected)
                return receipt["result"]
            # Re-selection is a new reviewed operation, bound to the exact latest
            # receipt. An older receipt can never be replayed to restore a rate.
            if (
                expected.get("previousConfirmation") != {key: receipt[key] for key in ("operationKey", "requestSha256")}
                or expected["operationKey"] in seen or len(entries) >= 100
            ):
                raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
            history = entries
        elif expected.get("previousConfirmation"):
            raise UserError("NATIVE_DELIVERY_IDEMPOTENCY_CONFLICT")
        if (
            not carrier.active or not carrier.website_published
            or carrier.company_id.id != 1 or carrier.website_id.id != 1
            or carrier not in self.available_carrier_ids
            or revision(order.write_date) != expected["orderRevision"]
            or revision(order.partner_shipping_id.write_date) != expected["addressRevision"]
            or revision(carrier.write_date) != expected["carrierRevision"]
            or revision(self.write_date) != expected["wizardRevision"]
            or order_fingerprint(order) != expected["orderFingerprint"]
            or address_fingerprint(order.partner_shipping_id) != expected["addressFingerprint"]
            or not order.partner_shipping_id.active
            or order.partner_shipping_id.company_id.id not in (False, 1)
            or (order.partner_shipping_id != order.partner_id and order.partner_shipping_id.parent_id != order.partner_id)
        ):
            raise UserError("NATIVE_DELIVERY_RATE_CHANGED")
        # Native calculation under the same locks. No customer price, tax or FX is written.
        self.update_price()
        if minor_units(self.delivery_price) != expected["deliveryPriceMinor"]:
            raise UserError("NATIVE_DELIVERY_RATE_CHANGED")
        self.button_confirm()
        order.invalidate_recordset()
        self._tngo_assert_applied(order, expected)
        result = {"operationKey": expected["operationKey"], "nativeOrderId": order.id, "applied": True, "mode": "test"}
        order.tngo_delivery_confirmation = {"operationKey": expected["operationKey"], "requestSha256": fingerprint, "result": result, **({"history": history} if history else {})}
        return result
