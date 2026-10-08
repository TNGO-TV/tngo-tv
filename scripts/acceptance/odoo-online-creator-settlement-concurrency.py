"""Actual concurrent/stale native settlement transactions; synthetic disposable DB only."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-settlement-native.py").read_text().split("initial=envelope()")[0],"settlement-fixture","exec"))
import threading
value=envelope(123,2,"concurrent")
action_id=settle_action.id
actor=env.ref("base.user_admin").id
env.cr.commit()
registry=env.registry
def current(cr):
    return type(env)(cr,actor,{"allowed_company_ids":[1],"website_id":1,"mail_create_nosubscribe":True,"mail_create_nolog":True,"tracking_disable":True})
def run(scope):
    return scope["ir.actions.server"].browse(action_id).with_context(active_model="res.company",active_id=1,active_ids=[1],tngo_creator_settlement=value).run()
ready,release=threading.Event(),threading.Event()
result,failures={},[]
def first():
    try:
        with registry.cursor() as cr:
            scope=current(cr);cr.execute("SELECT pg_backend_pid()");result["firstBackend"]=cr.fetchone()[0]
            result["first"]=run(scope);ready.set();assert release.wait(15);cr.commit()
    except Exception as error:
        failures.append({"type":type(error).__name__,"message":str(error).splitlines()[0]});ready.set()
def second():
    try:
        with registry.cursor() as cr:
            scope=current(cr);cr.execute("SELECT pg_backend_pid()");result["secondBackend"]=cr.fetchone()[0]
            result["unexpectedSecond"]=run(scope);cr.commit()
    except Exception as error:result["contenderError"]={"type":type(error).__name__,"message":str(error).splitlines()[0]}
stale=registry.cursor()
stale_scope=current(stale)
stale_scope["res.company"].browse(1).read(["x_tngo_creator_lock_revision"])
one,two=threading.Thread(target=first),threading.Thread(target=second)
one.start();assert ready.wait(15) and not failures,failures
try:
    two.start();two.join(10);assert not two.is_alive() and "unexpectedSecond" not in result
    assert "lock" in result["contenderError"]["message"].lower()
finally:
    release.set();one.join(15)
assert not failures and not one.is_alive()
try:
    run(stale_scope)
except Exception as error:
    assert type(error).__name__=="SerializationFailure",str(error)
    result["staleOutcome"]=type(error).__name__
else:raise AssertionError("Old snapshot executed a new financial operation")
finally:stale.rollback();stale.close()
with registry.cursor() as cr:
    scope=current(cr);observed=run(scope);assert observed==result["first"]
    inv=scope["account.move"].browse(observed["nativeInvoiceId"])
    assert inv.payment_state=="paid" and inv.amount_residual==0 and len(inv.reversal_move_ids)==1
    assert sorted(inv.reversal_move_ids.ids)==observed["creditNoteIds"]
    receipt=inv.x_tngo_creator_settlement_receipt
    assert receipt["result"]==observed and receipt["refundedMinor"]==123
    ids=[observed["paymentId"],*observed["refundPaymentIds"]]
    payments=scope["account.payment"].browse(ids)
    assert len(payments)==2 and all(p.is_reconciled and p.is_matched for p in payments)
    result["recovered"]={"sameReceipt":True,"originalPayments":1,"refundPayments":1,"credits":1,"grossMinor":10000,"refundedMinor":123}
    cr.commit()
print("TNGO_CREATOR_SETTLEMENT_CONCURRENCY="+json.dumps(result,sort_keys=True))
