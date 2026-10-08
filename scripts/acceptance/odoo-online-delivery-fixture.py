"""Actual Odoo20 XML import and guarded-action acceptance in a disposable database.
Run only via the Odoo shell; it must never target the SaaS tenant.
"""
import base64
import copy
import hashlib
import io
import json
from pathlib import Path
import zipfile

from odoo import Command
from odoo.exceptions import UserError

assert env.cr.dbname == "tngo_online20_delivery_acceptance", "Disposable acceptance database required"
assert env.uid == 1, "Synthetic acceptance executor only"
MODULE = Path("/tngo-source/tngo_merchandise_delivery_online")
archive = io.BytesIO()
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as package:
    for path in sorted(MODULE.rglob("*")):
        if path.is_file() and path.name != "README.md":
            package.write(path, "tngo_merchandise_delivery_online/" + str(path.relative_to(MODULE)))
wizard = env["base.import.module"].create({"module_file": base64.b64encode(archive.getvalue()).decode(), "force": True, "with_demo": False})
import_result = wizard.import_module()
env.cr.commit()
env.invalidate_all()
action = env.ref("tngo_merchandise_delivery_online.confirm_test_delivery")
assert action.state == "code" and action.model_id.model == "choose.delivery.carrier"
assert action.group_ids == env.ref("base.group_system")
assert not action.binding_model_id and not action.website_published
for name in ["x_tngo_merchandise_test_order", "x_tngo_delivery_confirmation"]:
    field = env["ir.model.fields"].search([("model", "=", "sale.order"), ("name", "=", name)])
    assert field.state == "manual" and field.groups == env.ref("base.group_system") and not field.copied
env.company.currency_id = env.ref("base.USD")
website = env["website"].browse(1)
website.company_id = env.company
env = env(context=dict(env.context, allowed_company_ids=[1], website_id=1, mail_create_nosubscribe=True, mail_create_nolog=True, tracking_disable=True))
action = env.ref("tngo_merchandise_delivery_online.confirm_test_delivery")

def revision(value):
    return value.strftime("%Y-%m-%dT%H:%M:%S.000Z")

def minor(value):
    return round(value * 100)

def digest(value, sorted_keys=False):
    return hashlib.sha256(json.dumps(value, sort_keys=sorted_keys, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()

def snapshots(order):
    address = order.partner_shipping_id
    order_values = [order.id, order.company_id.id, order.website_id.id, order.partner_id.id,
        address.id, order.client_order_ref, order.state, order.currency_id.name,
        minor(order.amount_untaxed), minor(order.amount_tax), minor(order.amount_total), revision(order.write_date),
        [[line.id, order.id, line.product_id.id, int(line.product_uom_qty), minor(line.price_unit),
          minor(line.price_subtotal), minor(line.price_tax), minor(line.price_total), bool(line.is_delivery)]
         for line in order.order_line.sorted("id")]]
    address_values = [address.id, address.company_id.id or None, address.parent_id.id or None, address.active,
        address.name, address.street, address.street2 or "", address.city, address.zip, address.country_id.id,
        address.state_id.id or None, revision(address.write_date)]
    return order_values, address_values

def fixture(suffix="a"):
    partner = env["res.partner"].create({"name": "TNGo native20 synthetic account " + suffix, "company_id": 1})
    address = env["res.partner"].create({"name": "TNGo native20 synthetic recipient", "parent_id": partner.id,
        "company_id": 1, "type": "delivery", "street": "45 Native Test", "city": "Test", "zip": "10001", "country_id": env.ref("base.us").id})
    pricelist = env["product.pricelist"].create({"name": "TNGo native20 synthetic USD", "currency_id": env.ref("base.USD").id, "company_id": 1})
    product = env["product.product"].create({"name": "TNGo native20 synthetic product", "type": "consu", "list_price": 25, "company_id": 1, "taxes_id": [Command.clear()]})
    delivery_product = env["product.product"].create({"name": "TNGo native20 synthetic delivery", "type": "service", "company_id": 1, "taxes_id": [Command.clear()]})
    carrier = env["delivery.carrier"].create({"name": "TNGo native20 fixed carrier", "delivery_type": "fixed",
        "fixed_price": 5, "product_id": delivery_product.id, "company_id": 1, "website_id": 1, "website_published": True})
    order = env["sale.order"].create({"company_id": 1, "website_id": 1, "partner_id": partner.id,
        "partner_shipping_id": address.id, "partner_invoice_id": partner.id, "pricelist_id": pricelist.id,
        "client_order_ref": "tngo:merchandise:merch_" + suffix * 64, "x_tngo_merchandise_test_order": True,
        "order_line": [Command.create({"product_id": product.id, "product_uom_qty": 2, "price_unit": 25, "tax_ids": [Command.clear()]})]})
    wizard = env["choose.delivery.carrier"].create({"order_id": order.id, "carrier_id": carrier.id})
    wizard.update_price()
    env.flush_all()
    return order, wizard, carrier, address

def payload(order, wizard, carrier, number=3, previous=None):
    order_values, address_values = snapshots(order)
    expected = {"wizardId": wizard.id, "nativeOrderId": order.id, "partnerId": order.partner_id.id,
        "shippingPartnerId": order.partner_shipping_id.id, "carrierId": carrier.id, "carrierRevision": revision(carrier.write_date),
        "orderRevision": revision(order.write_date), "addressRevision": revision(order.partner_shipping_id.write_date),
        "wizardRevision": revision(wizard.write_date), "orderFingerprint": digest(order_values), "addressFingerprint": digest(address_values),
        "deliveryPriceMinor": minor(wizard.delivery_price), "currency": "USD", "companyId": 1, "websiteId": 1, "mode": "test",
        "operationKey": "tngo:merchandise:shipping:" + order.client_order_ref.removeprefix("tngo:merchandise:") + ":" + str(number)}
    if previous:
        expected["previousConfirmation"] = {key: previous[key] for key in ("operationKey", "requestSha256")}
    return {"expected": expected, "requestSha256": digest(expected, True), "orderSnapshot": order_values, "addressSnapshot": address_values}

def run(wizard, request):
    return action.with_context(active_model="choose.delivery.carrier", active_id=wizard.id, active_ids=[wizard.id], tngo_delivery=request).run()

