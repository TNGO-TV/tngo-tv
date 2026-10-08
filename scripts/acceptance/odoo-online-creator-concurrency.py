"""Native PostgreSQL contention, lost-response replay and receipt durability."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))
import threading
import time
data = request("Concurrent" + str(int(time.time())))
action_id = action_record.id
env.cr.commit()
registry = env.registry
ready, release = threading.Event(), threading.Event()
result, failures = {}, []
def current(cr):
    return type(env)(cr, env.ref("base.user_admin").id, {"allowed_company_ids": [1], "website_id": 1,
        "mail_create_nosubscribe": True, "mail_create_nolog": True, "tracking_disable": True})
def run(scope):
    return scope["ir.actions.server"].browse(action_id).with_context(active_model="res.company", active_id=1, active_ids=[1], tngo_creator_invoice=data).run()
def first():
    try:
        with registry.cursor() as cr:
            scope = current(cr)
            cr.execute("SELECT pg_backend_pid()")
            result["firstBackend"] = cr.fetchone()[0]
            result["first"] = run(scope)
            ready.set()
            assert release.wait(15)
            cr.commit()
    except Exception as error:
        failures.append({"thread": "first", "type": type(error).__name__, "message": str(error).splitlines()[0]})
        ready.set()
def second():
    try:
        with registry.cursor() as cr:
            scope = current(cr)
            cr.execute("SELECT pg_backend_pid()")
            result["secondBackend"] = cr.fetchone()[0]
            result["unexpectedSecond"] = run(scope)
            cr.commit()
    except Exception as error:
        result["contenderError"] = {"type": type(error).__name__, "message": str(error).splitlines()[0]}
one = threading.Thread(target=first)
two = threading.Thread(target=second)
one.start()
assert ready.wait(15) and not failures, failures
try:
    two.start()
    two.join(10)
    assert not two.is_alive() and "unexpectedSecond" not in result
    assert "lock" in result["contenderError"]["message"].lower(), result
    assert result["firstBackend"] != result["secondBackend"]
finally:
    release.set()
    one.join(15)
assert not one.is_alive() and not failures, failures
with registry.cursor() as cr:
    scope = current(cr)
    receipt = run(scope)
    assert receipt == result["first"]
    invoices = scope["account.move"].search([("x_tngo_creator_invoice_id", "=", data["source"]["invoiceId"])])
    customers = scope["res.partner"].search([("x_tngo_creator_account", "=", data["source"]["accountUserId"])])
    assert len(invoices) == 1 and len(customers) == 1
    assert invoices.state == "posted" and invoices.amount_total == 100 and invoices.amount_residual == 100
    assert invoices.x_tngo_creator_posting_receipt["request"] == data
    result["afterLostAcknowledgement"] = {"replayed": True, "invoiceCount": 1, "customerCount": 1, "totalMinor": 10000,
        "residualMinor": 10000, "state": "posted"}
    cr.commit()
print("TNGO_CREATOR_CONCURRENCY=" + json.dumps(result, sort_keys=True))
