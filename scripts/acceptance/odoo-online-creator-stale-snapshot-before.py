"""Before-fix reproduction: lock-only anchor cannot invalidate an older snapshot."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))
data = request("StaleBefore")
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
    two = run(current(stale))
    stale.commit()
assert one["nativeInvoiceId"] != two["nativeInvoiceId"]
with env.registry.cursor() as fresh:
    invoices = current(fresh)["account.move"].search_count([("x_tngo_creator_invoice_id","=",data["source"]["invoiceId"])])
    assert invoices == 2
print("TNGO_CREATOR_STALE_BEFORE=" + json.dumps({"reproduced":True,"invoiceCount":invoices,"reason":"Company anchor was locked but not written; the older repeatable-read snapshot missed the committed invoice"}))
