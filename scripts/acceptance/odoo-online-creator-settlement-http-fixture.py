"""Only disposable native credentials, kept in a mode0600 temporary Docker volume."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))

module=Path("/tngo-source/tngo_creator_settlement_online")
archive=io.BytesIO()
with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as bundle:
    for item in sorted(module.rglob("*")):
        if item.is_file() and item.suffix in (".py",".xml"):bundle.write(item,"tngo_creator_settlement_online/"+str(item.relative_to(module)))
env["base.import.module"].create({"module_file":base64.b64encode(archive.getvalue()).decode(),"force":True,"with_demo":False}).import_module()
env.cr.commit();env.invalidate_all()
company=env["res.company"].browse(1)
cash=env["account.account"].create({"name":"Synthetic settlement bank","code":"TGCS1000","account_type":"asset_cash","company_ids":[Command.set([1])]})
bank=env["account.journal"].create({"name":"Synthetic settlement bank","code":"TGCS","type":"bank","company_id":1,"currency_id":usd.id,"default_account_id":cash.id})
inbound=bank.inbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
outbound=bank.outbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
assert len(inbound)==len(outbound)==1
inbound.payment_account_id=cash;outbound.payment_account_id=cash
settlement_config={"schemaVersion":1,"revision":1,"enabled":True,"mode":"test","companyId":1,"websiteId":1,"journalId":bank.id,"inboundMethodId":inbound.id,"outboundMethodId":outbound.id,"bankAccountId":cash.id}
company.write({"x_tngo_creator_settlement_config":settlement_config})
settle_action=env.ref("tngo_creator_settlement_online.settle_test_creator_invoice")

import datetime
admin = env.ref("base.user_admin")
key = env["res.users.apikeys"].with_user(admin)._generate("rpc", "Disposable Creator invoice acceptance", datetime.datetime.now() + datetime.timedelta(hours=1))
private = Path("/var/lib/odoo/tngo-creator-private.json")
private.write_text(json.dumps({"apiKey": key, "database": env.cr.dbname, "actionId": action_record.id, "config": config,"settlementActionId":settle_action.id,"settlementConfig":settlement_config}))
private.chmod(0o600)
env.cr.commit()
print("TNGO_CREATOR_HTTP_FIXTURE=" + json.dumps({"database": env.cr.dbname, "keyPrinted": False, "scope": "disposable rpc", "expiresInHours": 1}))
