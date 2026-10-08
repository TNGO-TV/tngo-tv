import importlib.util,json,sys,copy,hashlib,subprocess
from pathlib import Path
sys.dont_write_bytecode=True
root=Path("/srv/ammosync/workspaces/tngo-next15-media-20261008/.sites-runtime/tmp/online-action-frozen-20aa382")
spec=importlib.util.spec_from_file_location("online_action_review",root/"tests/odoo_online_delivery_action_test.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
results=[]
for field,value in [("partner_id",m.legacy.Record(555)),("company_id",m.legacy.Record(3)),("website_id",m.legacy.Record(3)),("currency_id",m.legacy.Record(44,name="ZAR")),("state","sale")]:
 f=m.legacy.Fixture();m.attach(f);payload=m.payload(f);original=f.wizard.button_confirm
 def changed(field=field,value=value):
  original();setattr(f.order,field,value)
 f.wizard.button_confirm=changed
 try:
  answer=m.execute(f,payload)
  result={"case":"native post-confirm "+field+" changed","accepted":True,"result":answer,"receiptStored":bool(f.order.x_tngo_delivery_confirmation)}
 except Exception as exc:
  result={"case":"native post-confirm "+field+" changed","accepted":False,"error":str(exc),"receiptStored":bool(f.order.x_tngo_delivery_confirmation)}
 results.append(result)
print(json.dumps({"candidate":"20aa382fb92cdcdac1477f4b3b66d4edf3c576d7","syntheticActualActionExecution":True,"actualOnlineExecution":False,"results":results},indent=2))
