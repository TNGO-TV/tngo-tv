"""Run through Odoo shell only in the disposable native acceptance database."""
import copy
import json
import threading
import time

from odoo import Command
from odoo.api import Environment
from odoo.exceptions import UserError
from odoo.addons.tngo_merchandise_delivery.models.delivery_guard import address_fingerprint, order_fingerprint, revision

assert env.cr.dbname == "tngo_native_delivery_acceptance", "Disposable acceptance database required"
assert env.uid == 1, "Synthetic acceptance executor only"
env.company.currency_id = env.ref("base.USD")
website = env["website"].browse(1)
website.company_id = env.company
partner = env["res.partner"].create({"name": "TNGo concurrency synthetic account", "company_id": 1})
address = env["res.partner"].create({
    "name": "TNGo concurrency synthetic address", "parent_id": partner.id, "company_id": 1,
    "type": "delivery", "street": "45 Concurrency Test", "city": "Test", "zip": "10001",
    "country_id": env.ref("base.us").id,
})
pricelist = env["product.pricelist"].create({
    "name": "TNGo concurrency synthetic USD", "currency_id": env.ref("base.USD").id, "company_id": 1,
})
product = env["product.product"].create({
    "name": "TNGo concurrency synthetic product", "type": "consu", "list_price": 25,
    "company_id": 1, "taxes_id": [Command.clear()],
})
delivery_product = env["product.product"].create({
    "name": "TNGo concurrency synthetic delivery", "type": "service", "company_id": 1,
    "taxes_id": [Command.clear()],
})
carrier = env["delivery.carrier"].create({
    "name": "TNGo concurrency fixed carrier", "delivery_type": "fixed", "fixed_price": 5,
    "product_id": delivery_product.id, "company_id": 1, "website_id": 1, "website_published": True,
})
order = env["sale.order"].create({
    "company_id": 1, "website_id": 1, "partner_id": partner.id, "partner_shipping_id": address.id,
    "partner_invoice_id": partner.id, "pricelist_id": pricelist.id,
    "client_order_ref": "tngo:merchandise:merch_" + "c" * 64, "tngo_merchandise_test_order": True,
    "order_line": [Command.create({"product_id": product.id, "product_uom_qty": 2, "price_unit": 25, "tax_ids": [Command.clear()]})],
})
wizard = env["choose.delivery.carrier"].create({"order_id": order.id, "carrier_id": carrier.id})
wizard.update_price()
env.flush_all()
expected = {
    "wizardId": wizard.id, "nativeOrderId": order.id, "partnerId": partner.id,
    "shippingPartnerId": address.id, "carrierId": carrier.id,
    "carrierRevision": revision(carrier.write_date), "orderRevision": revision(order.write_date),
    "addressRevision": revision(address.write_date), "wizardRevision": revision(wizard.write_date),
    "orderFingerprint": order_fingerprint(order), "addressFingerprint": address_fingerprint(address),
    "deliveryPriceMinor": 500, "currency": "USD", "companyId": 1, "websiteId": 1,
    "mode": "test", "operationKey": "tngo:merchandise:shipping:merch_" + "c" * 64 + ":3",
}
order_id, wizard_id = order.id, wizard.id
# Only this explicitly disposable database contains these synthetic committed records.
env.cr.commit()
registry = env.registry
held, release, second_started = threading.Event(), threading.Event(), threading.Event()
result = {}
errors = []

def first():
    try:
        with registry.cursor() as cr:
            scope = Environment(cr, 1, {"allowed_company_ids": [1], "website_id": 1})
            result["first"] = scope["choose.delivery.carrier"].browse(wizard_id).tngo_confirm_delivery(expected)
            held.set()
            assert release.wait(10), "First transaction release timed out"
            cr.commit()
    except Exception as error:
        errors.append(("first", type(error).__name__, str(error)))
        held.set()

competing = dict(expected, operationKey=expected["operationKey"].removesuffix(":3") + ":7")

def second():
    try:
        with registry.cursor() as cr:
            scope = Environment(cr, 1, {"allowed_company_ids": [1], "website_id": 1})
            cr.execute("SELECT pg_backend_pid()")
            result["secondBackend"] = cr.fetchone()[0]
            second_started.set()
            result["secondUnexpectedSuccess"] = scope["choose.delivery.carrier"].browse(wizard_id).tngo_confirm_delivery(competing)
            cr.commit()
    except Exception as error:
        result["secondError"] = {"type": type(error).__name__, "sqlstate": getattr(error, "pgcode", None), "message": str(error)}

a = threading.Thread(target=first)
b = threading.Thread(target=second)
a.start()
assert held.wait(10) and not errors, errors
b.start()
assert second_started.wait(10), "Second transaction did not start"
blocked = False
try:
    for _ in range(50):
        with registry.cursor() as cr:
            cr.execute("SELECT wait_event_type,wait_event FROM pg_stat_activity WHERE pid=%s", [result["secondBackend"]])
            row = cr.fetchone()
            if row and row[0] == "Lock":
                blocked = True
                result["observedWait"] = {"type": row[0], "event": row[1]}
                break
        time.sleep(0.1)
finally:
    release.set()
    a.join(10)
    b.join(10)
assert not a.is_alive() and not b.is_alive(), "Concurrent executor did not finish"
assert not errors, errors
assert blocked, "Actual PostgreSQL lock wait was not observed"
assert "secondUnexpectedSuccess" not in result, result
assert result["secondError"]["sqlstate"] == "40001" or "IDEMPOTENCY_CONFLICT" in result["secondError"]["message"], result
with registry.cursor() as cr:
    scope = Environment(cr, 1, {"allowed_company_ids": [1], "website_id": 1})
    current = scope["sale.order"].browse(order_id)
    receipt = copy.deepcopy(current.tngo_delivery_confirmation)
    line_ids = current.order_line.filtered("is_delivery").ids
    assert len(line_ids) == 1 and current.amount_total == 55
    assert receipt["operationKey"] == expected["operationKey"]
    try:
        scope["choose.delivery.carrier"].browse(wizard_id).tngo_confirm_delivery(competing)
        raise AssertionError("Competing operation unexpectedly accepted after retry")
    except UserError as error:
        assert "IDEMPOTENCY_CONFLICT" in str(error), error
    replay = scope["choose.delivery.carrier"].browse(wizard_id).tngo_confirm_delivery(expected)
    assert replay == result["first"]
    assert current.order_line.filtered("is_delivery").ids == line_ids
    assert current.tngo_delivery_confirmation == receipt
    result["afterRetry"] = {"competingOperationRejected": True, "originalReplayIdempotent": True, "deliveryLineCount": 1, "totalMinor": 5500}
result["provenance"] = "Actual Odoo19 model methods and two PostgreSQL transactions; synthetic disposable database, no provider or dispatch"
print("TNGO_NATIVE_CONCURRENCY_RESULT=" + json.dumps(result, sort_keys=True))
