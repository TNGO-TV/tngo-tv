"""After-fix native stale snapshot rejection, rollback and exact fresh retry."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))
data = request("StaleAfter")
action_id = action_record.id
admin_id = env.ref("base.user_admin").id
env.cr.commit()
def current(cr):
    return type(env)(cr, admin_id, {"allowed_company_ids":[1],"website_id":1,"mail_create_nosubscribe":True,"mail_create_nolog":True,"tracking_disable":True})
def run(scope):
    return scope["ir.actions.server"].browse(action_id).with_context(active_model="res.company",active_id=1,active_ids=[1],tngo_creator_invoice=data).run()
with env.registry.cursor() as stale:
    stale.execute("SELECT x_tngo_creator_test_config FROM res_company WHERE id=1")
    stale.fetchone()
    with env.registry.cursor() as first:
        one = run(current(first))
        first.commit()
    try:
        run(current(stale))
        raise AssertionError("Stale snapshot unexpectedly posted")
    except Exception as error:
        assert "serialize" in str(error).lower() or "serialization" in type(error).__name__.lower(), (type(error).__name__,str(error).splitlines()[0])
        failure = type(error).__name__
        stale.rollback()
with env.registry.cursor() as fresh:
    scope = current(fresh)
    assert run(scope) == one
    invoices = scope["account.move"].search_count([("x_tngo_creator_invoice_id","=",data["source"]["invoiceId"])])
    customers = scope["res.partner"].search_count([("x_tngo_creator_account","=",data["source"]["accountUserId"])])
    assert invoices == 1 and customers == 1
    fresh.commit()
print("TNGO_CREATOR_STALE_AFTER=" + json.dumps({"passed":True,"invoiceCount":invoices,"customerCount":customers,"staleOutcome":failure,"freshRetry":"exact original receipt"}))
