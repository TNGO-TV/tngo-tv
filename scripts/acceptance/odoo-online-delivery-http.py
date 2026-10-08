"""One request to the private, disposable container endpoint. Never a tenant proxy."""
import json
import sys
import urllib.request
import urllib.error
request = json.load(sys.stdin)
assert set(request) == {"path", "headers", "body"}
assert request["path"].startswith("/json/2/")
assert len(request["path"]) < 200 and "?" not in request["path"] and ".." not in request["path"]
headers = dict(request["headers"])
headers["X-Odoo-Database"] = "tngo_online20_delivery_acceptance"
call = urllib.request.Request("http://127.0.0.1:8069" + request["path"], data=request["body"].encode(), headers=headers, method="POST")
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
try:
    result = opener.open(call, timeout=12)
except urllib.error.HTTPError as error:
    result = error
body = result.read(13000000).decode()
print(json.dumps({"status": result.status, "body": body, "contentType": result.headers.get("content-type", "application/json")}))
