"""Only disposable native credentials, kept in a mode0600 temporary Docker volume."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(), "creator-fixture", "exec"))
import datetime
admin = env.ref("base.user_admin")
key = env["res.users.apikeys"].with_user(admin)._generate("rpc", "Disposable Creator invoice acceptance", datetime.datetime.now() + datetime.timedelta(hours=1))
private = Path("/var/lib/odoo/tngo-creator-private.json")
private.write_text(json.dumps({"apiKey": key, "database": env.cr.dbname, "actionId": action_record.id, "config": config}))
private.chmod(0o600)
env.cr.commit()
print("TNGO_CREATOR_HTTP_FIXTURE=" + json.dumps({"database": env.cr.dbname, "keyPrinted": False, "scope": "disposable rpc", "expiresInHours": 1}))
