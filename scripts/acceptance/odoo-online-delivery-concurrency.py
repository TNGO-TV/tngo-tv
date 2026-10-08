"""Actual Odoo20 action contention; disposable database only."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-delivery-fixture.py").read_text(), "online20-fixture", "exec"))
import threading

order, wizard, carrier, address = fixture("c")
request = payload(order, wizard, carrier)
order_id, wizard_id, action_id = order.id, wizard.id, action.id
env.cr.commit()
registry = env.registry
ready, release = threading.Event(), threading.Event()
result, failures = {}, []
def scope(cr):
    return type(env)(cr, 1, {"allowed_company_ids": [1], "website_id": 1, "mail_create_nosubscribe": True, "mail_create_nolog": True, "tracking_disable": True})
def invoke(current, data):
    return current["ir.actions.server"].browse(action_id).with_context(active_model="choose.delivery.carrier",
        active_id=wizard_id, active_ids=[wizard_id], tngo_delivery=data).run()
def first():
    try:
        with registry.cursor() as cr:
            current = scope(cr)
            cr.execute("SELECT pg_backend_pid()")
            result["firstBackend"] = cr.fetchone()[0]
            result["first"] = invoke(current, request)
            ready.set()
            assert release.wait(15), "Holder did not receive release"
            cr.commit()
    except Exception as error:
        failures.append({"thread": "first", "type": type(error).__name__, "message": str(error)})
        ready.set()
competing = copy.deepcopy(request)
competing["expected"]["operationKey"] = competing["expected"]["operationKey"].removesuffix(":3") + ":7"
competing["requestSha256"] = digest(competing["expected"], True)
def second():
    try:
        with registry.cursor() as cr:
            current = scope(cr)
            cr.execute("SELECT pg_backend_pid()")
            result["secondBackend"] = cr.fetchone()[0]
            result["unexpectedSecondSuccess"] = invoke(current, competing)
            cr.commit()
    except Exception as error:
        # safe_eval wraps native LockError; preserve only its first line, not full action source.
        result["contenderError"] = {"type": type(error).__name__, "message": str(error).splitlines()[0]}
a = threading.Thread(target=first)
b = threading.Thread(target=second)
a.start()
assert ready.wait(15) and not failures, failures
try:
    b.start()
    b.join(10)
    assert not b.is_alive(), "SKIP LOCKED contender unexpectedly waited"
    assert "unexpectedSecondSuccess" not in result, result
    assert "lock" in result["contenderError"]["message"].lower(), result
    assert result["firstBackend"] != result["secondBackend"]
finally:
    release.set()
    a.join(15)
assert not a.is_alive() and not failures, failures
with registry.cursor() as cr:
    current = scope(cr)
    saved = current["sale.order"].browse(order_id)
    receipt = copy.deepcopy(saved.x_tngo_delivery_confirmation)
    ids = saved.order_line.filtered("is_delivery").ids
    assert len(ids) == 1 and saved.amount_total == 55
    try:
        with cr.savepoint():
            invoke(current, competing)
            raise AssertionError("Competing operation unexpectedly accepted after holder committed")
    except Exception as error:
        assert "IDEMPOTENCY_CONFLICT" in str(error), error
    assert invoke(current, request) == result["first"]
    assert saved.order_line.filtered("is_delivery").ids == ids
    assert saved.x_tngo_delivery_confirmation == receipt
    result["afterCommit"] = {"originalReplay": True, "competingRejected": True, "deliveryLines": 1, "totalMinor": 5500}
print("TNGO_ONLINE20_CONCURRENCY=" + json.dumps(result, sort_keys=True))
