"""Prepare only synthetic records and short-lived credentials inside disposable Odoo20."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-delivery-fixture.py").read_text(), "online20-fixture", "exec"))
import datetime
import os
fixtures = {}
for suffix in ("d", "e", "f"):
    order, wizard, carrier, address = fixture(suffix)
    fixtures[suffix] = {"request": payload(order, wizard, carrier), "orderId": order.id}
admin = env.ref("base.user_admin")
assert admin.active and admin.has_group("base.group_system")
key = env["res.users.apikeys"].with_user(admin)._generate("rpc", "Disposable TNGo Online20 acceptance", datetime.datetime.now() + datetime.timedelta(hours=1))
private = Path("/var/lib/odoo/tngo-online20-private.json")
private.write_text(json.dumps({"apiKey": key, "database": env.cr.dbname, "fixtures": fixtures,
    "descriptor": {"actionId": action.id, "modelId": action.model_id.id, "administratorGroupId": env.ref("base.group_system").id}}))
private.chmod(0o600)
env.cr.commit()
print("TNGO_ONLINE20_HTTP_FIXTURE=" + json.dumps({"syntheticOrders": len(fixtures), "keyScope": "isolated rpc", "expiresInHours": 1, "keyPrinted": False, "database": env.cr.dbname}))
