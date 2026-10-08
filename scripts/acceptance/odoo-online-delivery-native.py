"""Actual imported XML action and PostgreSQL rollback acceptance."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-delivery-fixture.py").read_text(), "online20-fixture", "exec"))
order, wizard, carrier, address = fixture()
request = payload(order, wizard, carrier)
result = run(wizard, request)
assert result == {"operationKey": request["expected"]["operationKey"], "nativeOrderId": order.id, "applied": True, "mode": "test"}
assert order.amount_total == 55 and len(order.order_line.filtered("is_delivery")) == 1
assert order.x_tngo_delivery_confirmation["request"] == request
line_ids = order.order_line.filtered("is_delivery").ids
assert run(wizard, request) == result
assert order.order_line.filtered("is_delivery").ids == line_ids
print("TNGO_ONLINE20_NATIVE_RESULT=" + json.dumps({"importedUsing": "base.import.module.import_module", "importResult": import_result,
    "sourceSha256": hashlib.sha256(action.code.strip().encode()).hexdigest(),
    "actionId": action.id, "modelId": action.model_id.id, "administratorGroupId": env.ref("base.group_system").id,
    "actualSafeEval": True, "apply": result, "exactReplay": True, "deliveryLineCount": 1, "totalMinor": 5500}, sort_keys=True))
env.cr.rollback()

# Each failure is executed in a genuine PostgreSQL savepoint. Test-created
# records stay inside this disposable database, never the tenant.
from unittest.mock import patch

cases = ["xml_import", "native_apply", "exact_replay"]
def rejects(order, wizard, request, code, alteration=None, target=None):
    receipt = copy.deepcopy(order.x_tngo_delivery_confirmation)
    lines = order.order_line.ids
    values = (order.partner_id.id, order.company_id.id, order.website_id.id, order.state, order.client_order_ref, order.x_tngo_merchandise_test_order)
    try:
        with env.cr.savepoint():
            if alteration:
                alteration()
            (target or action).with_context(active_model="choose.delivery.carrier", active_id=wizard.id, active_ids=[wizard.id], tngo_delivery=request).run()
            raise AssertionError("Expected native rejection: " + code)
    except Exception as error:
        assert code in str(error), (type(error).__name__, str(error))
    env.invalidate_all()
    assert order.x_tngo_delivery_confirmation == receipt
    assert order.order_line.ids == lines
    assert (order.partner_id.id, order.company_id.id, order.website_id.id, order.state, order.client_order_ref, order.x_tngo_merchandise_test_order) == values

order, wizard, carrier, address = fixture("b")
request = payload(order, wizard, carrier)
rejects(order, wizard, request, "RATE_CHANGED", lambda: address.write({"street": "Changed after review"}))
rejects(order, wizard, request, "RATE_CHANGED", lambda: order.order_line.write({"price_unit": 26}))
rejects(order, wizard, request, "RATE_CHANGED", lambda: carrier.write({"fixed_price": 7}))
rejects(order, wizard, request, "RATE_CHANGED", lambda: carrier.write({"website_published": False}))
rejects(order, wizard, request, "ORDER_CHANGED", lambda: order.write({"x_tngo_merchandise_test_order": False}))
cases.extend(["address_drift_rollback", "line_drift_rollback", "rate_drift_rollback", "carrier_revocation", "test_marker"])
native_confirm = type(wizard).button_confirm
foreign_partner = env["res.partner"].create({"name": "Synthetic foreign native20", "company_id": 1})
for label, values in [
    ("state", {"state": "sale"}), ("same_allowed_state", {"state": "sent"}),
    ("reference", {"client_order_ref": "changed"}), ("marker", {"x_tngo_merchandise_test_order": False}),
    ("partner", {"partner_id": foreign_partner.id}),
]:
    def changed(self, values=values):
        value = native_confirm(self)
        self.order_id.write(values)
        return value
    with patch.object(type(wizard), "button_confirm", changed):
        rejects(order, wizard, request, "ORDER_CHANGED")
    cases.append("post_confirm_" + label + "_rollback")
native_write = type(order).write
def fail_receipt(self, values):
    result = native_write(self, values)
    if "x_tngo_delivery_confirmation" in values:
        raise UserError("SYNTHETIC_RECEIPT_WRITE_FAILURE")
    return result
with patch.object(type(order), "write", fail_receipt):
    rejects(order, wizard, request, "SYNTHETIC_RECEIPT_WRITE_FAILURE")
cases.append("receipt_write_rollback")
user = env["res.users"].create({"name": "Synthetic denied action user", "login": "tngo-online20-denied",
    "group_ids": [Command.set([env.ref("base.group_user").id])], "company_id": 1, "company_ids": [Command.set([1])]})
try:
    with env.cr.savepoint():
        action.with_user(user).with_context(active_model="choose.delivery.carrier", active_id=wizard.id, active_ids=[wizard.id], tngo_delivery=request).run()
        raise AssertionError("Non-admin action unexpectedly executed")
except Exception as error:
    assert type(error).__name__ in ("AccessError", "UserError") or "Access" in str(error), error
cases.append("native_group_access")
result = run(wizard, request)
prior = copy.deepcopy(order.x_tngo_delivery_confirmation)
address.street = "Reviewed replacement address"
carrier.fixed_price = 7
wizard.update_price()
env.flush_all()
request2 = payload(order, wizard, carrier, 7, prior)
assert run(wizard, request2)["applied"]
assert order.x_tngo_delivery_confirmation["history"] == [prior]
assert order.amount_total == 57
ids = order.order_line.filtered("is_delivery").ids
assert run(wizard, request2)["applied"] and order.order_line.filtered("is_delivery").ids == ids
rejects(order, wizard, request, "IDEMPOTENCY_CONFLICT")
cases.extend(["reviewed_reselection", "reselection_exact_replay", "old_operation_rejected"])
env.cr.rollback()
print("TNGO_ONLINE20_NATIVE_CASES=" + json.dumps({"passed": len(cases), "cases": cases, "actualNativeSavepoints": True}, sort_keys=True))
