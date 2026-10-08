import importlib.util,json
from pathlib import Path
path=Path("/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/odoo_merchandise_delivery_guard_test.py")
spec=importlib.util.spec_from_file_location("review_fixture",path)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
results=[]
cases=[
("company changes while waiting for order lock","FROM sale_order WHERE",lambda f:setattr(f.order,"company_id",m.Record(2))),
("same-second order-line changes under line lock","FROM sale_order_line",lambda f:setattr(f.order.order_line[0],"price_unit",26)),
("shipping parent changes under partner lock","FROM res_partner",lambda f:setattr(f.order.partner_shipping_id,"parent_id",m.Record(999))),
("carrier withdrawn under carrier lock","FROM delivery_carrier",lambda f:setattr(f.carrier,"website_published",False)),
("payment starts before locked payment validation","FROM sale_order WHERE",lambda f:f.order.transaction_ids.append(m.Record(300,state="pending"))),
]
for name,needle,mutation in cases:
 f=m.Fixture();original=f.wizard.env.cr.execute;injected=[False]
 def execute(sql,args):
  original(sql,args)
  if not injected[0] and needle in sql: injected[0]=True;mutation(f)
 f.wizard.env.cr.execute=execute
 reply=f.wizard.tngo_confirm_delivery(f.expected)
 assert injected[0] and reply["applied"] is False and f.confirms==0 and not f.order.tngo_delivery_confirmation
 results.append({"name":name,"passed":True,"code":reply["code"],"nativeConfirms":f.confirms})
f=m.Fixture()
def deny(permission):raise m.AccessError("Scoped ORM write denied")
f.order.check_access=deny
try:f.wizard.tngo_confirm_delivery(f.expected);raise AssertionError("Expected ACL rejection")
except m.AccessError:pass
assert not f.wizard.env.cr.locks and f.confirms==0
results.append({"name":"Native order ACL denial rejects before lock/mutation","passed":True})
f=m.Fixture()
def uncertain_button():
 f.order.order_line.append(m.Record(999));raise RuntimeError("ambiguous native failure")
f.wizard.button_confirm=uncertain_button
try:f.wizard.tngo_confirm_delivery(f.expected);raise AssertionError("Expected ambiguous exception")
except RuntimeError:pass
assert len(f.order.order_line)==1 and not f.order.tngo_delivery_confirmation
results.append({"name":"Unexpected native exception propagates ambiguously after rollback","passed":True})
print(json.dumps({"scope":"Actual addon methods in ORM-shaped offline harness only; no real Odoo/PostgreSQL lock execution.","results":results},indent=2))
