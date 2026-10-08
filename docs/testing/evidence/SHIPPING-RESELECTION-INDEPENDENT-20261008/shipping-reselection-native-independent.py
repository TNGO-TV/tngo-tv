import importlib.util,json,copy,sys
from pathlib import Path
sys.dont_write_bytecode=True
path=Path('/srv/ammosync/workspaces/tngo-next15-templates-20261008/tests/odoo_merchandise_delivery_guard_test.py')
spec=importlib.util.spec_from_file_location('shipping_fixture',path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
results=[]
def next_request(f,prior,version=7):
 return dict(f.expected,operationKey=f.expected['operationKey'].rsplit(':',1)[0]+':'+str(version),previousConfirmation={k:prior[k] for k in ('operationKey','requestSha256')},orderRevision=m.guard.revision(f.order.write_date),wizardRevision=m.guard.revision(f.wizard.write_date),orderFingerprint=m.guard.order_fingerprint(f.order),addressFingerprint=m.guard.address_fingerprint(f.order.partner_shipping_id))
for kind in ('duplicate_history','foreign_history','substituted_result','changed_latest_hash'):
 f=m.Fixture();f.wizard.tngo_confirm_delivery(f.expected);prior=copy.deepcopy(f.order.tngo_delivery_confirmation);req=next_request(f,prior)
 if kind=='duplicate_history':f.order.tngo_delivery_confirmation['history']=[copy.deepcopy(prior)]
 if kind=='foreign_history':
  h=copy.deepcopy(prior);h['operationKey']=h['operationKey'].replace('a'*64,'b'*64);f.order.tngo_delivery_confirmation['history']=[h]
 if kind=='substituted_result':f.order.tngo_delivery_confirmation['result']['nativeOrderId']=999
 if kind=='changed_latest_hash':f.order.tngo_delivery_confirmation['requestSha256']='f'*64
 try:f.wizard.tngo_confirm_delivery(req);raise AssertionError('unexpected accepted '+kind)
 except m.UserError as e:assert 'IDEMPOTENCY_CONFLICT' in str(e),(kind,str(e))
 assert f.confirms==1
 results.append({'name':kind,'passed':True,'nativeConfirmations':1})
f=m.Fixture();f.wizard.tngo_confirm_delivery(f.expected);first=copy.deepcopy(f.order.tngo_delivery_confirmation)
second=next_request(f,first);f.wizard.tngo_confirm_delivery(second);latest=copy.deepcopy(f.order.tngo_delivery_confirmation)
third=next_request(f,first,11)
try:f.wizard.tngo_confirm_delivery(third);raise AssertionError('historical receipt reused')
except m.UserError as e:assert 'IDEMPOTENCY_CONFLICT' in str(e)
assert f.order.tngo_delivery_confirmation==latest and f.confirms==2
results.append({'name':'historical prior receipt cannot authorize a third operation','passed':True,'nativeConfirmations':2})
f=m.Fixture();f.wizard.tngo_confirm_delivery(f.expected);prior=copy.deepcopy(f.order.tngo_delivery_confirmation);req=next_request(f,prior)
f.admin=False
try:f.wizard.tngo_confirm_delivery(req);raise AssertionError('revoked native administrator accepted')
except m.AccessError:pass
assert f.confirms==1 and f.order.tngo_delivery_confirmation==prior
results.append({'name':'native administrator revocation rejects reselection preserving latest receipt','passed':True})
print(json.dumps({'scope':'Actual Python addon methods in offline ORM-shaped fixture, not real Odoo/PostgreSQL lock acceptance','results':results},indent=2))
