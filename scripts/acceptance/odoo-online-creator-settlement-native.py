"""Actual guarded native settlement tests. Disposable Odoo20 database only."""
from pathlib import Path
from unittest.mock import patch
import time
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(),"creator-fixture","exec"))
module=Path("/tngo-source/tngo_creator_settlement_online")
archive=io.BytesIO()
with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as bundle:
    for item in sorted(module.rglob("*")):
        if item.is_file() and item.suffix in (".py",".xml"):bundle.write(item,"tngo_creator_settlement_online/"+str(item.relative_to(module)))
env["base.import.module"].create({"module_file":base64.b64encode(archive.getvalue()).decode(),"force":True,"with_demo":False}).import_module()
env.cr.commit()
env.invalidate_all()
company=env["res.company"].browse(1)
cash=env["account.account"].search([("code","=","TGCS1000"),("company_ids","in",[1])],limit=1) or env["account.account"].create({"name":"Synthetic guarded Creator bank","code":"TGCS1000","account_type":"asset_cash","company_ids":[Command.set([1])]})
bank=env["account.journal"].search([("code","=","TGCS"),("company_id","=",1)],limit=1) or env["account.journal"].create({"name":"Synthetic guarded Creator bank","code":"TGCS","type":"bank","company_id":1,"currency_id":usd.id,"default_account_id":cash.id})
inbound=bank.inbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
outbound=bank.outbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
assert len(inbound)==len(outbound)==1
inbound.payment_account_id=cash
outbound.payment_account_id=cash
settlement_config={"schemaVersion":1,"revision":1,"enabled":True,"mode":"test","companyId":1,"websiteId":1,
    "journalId":bank.id,"inboundMethodId":inbound.id,"outboundMethodId":outbound.id,"bankAccountId":cash.id}
company.write({"x_tngo_creator_settlement_config":settlement_config})
assert company.x_tngo_creator_settlement_config==settlement_config
settle_action=env.ref("tngo_creator_settlement_online.settle_test_creator_invoice")
assert settle_action.model_id.model=="res.company" and settle_action.group_ids==env.ref("base.group_system")
assert not settle_action.binding_model_id and not settle_action.website_published
checks=["actual_data_module_import","restricted_action_metadata"]
data=request("GuardedSettlement"+str(time.time_ns()))
posted=invoke(data)
invoice=env["account.move"].browse(posted["nativeInvoiceId"])
def envelope(refunded=0,version=1,tag="base"):
    source=copy.deepcopy(data["source"]);source["refundedMinor"]=refunded;source["sourceVersion"]=version
    source["providerSha256"]=hashlib.sha256(tag.encode()).hexdigest();source.pop("sourceSha256")
    source["sourceSha256"]=digest(source)
    content={"schemaVersion":1,"source":source,"postingRequestSha256":data["requestSha256"],
        "nativeInvoiceId":invoice.id,"config":copy.deepcopy(settlement_config)}
    content["requestSha256"]=digest(content)
    return content
def settle(value,actor=None):
    action=settle_action.with_user(actor) if actor else settle_action
    return action.with_context(active_model="res.company",active_id=1,active_ids=[1],tngo_creator_settlement=value).run()
def counts():
    return (env["account.payment"].search_count([]),env["account.move"].search_count([]))
def rejects(label,value,mutation=None):
    before=counts()
    try:
        with env.cr.savepoint():
            if mutation:mutation()
            settle(value)
            raise AssertionError("Accepted invalid case "+label)
    except (UserError,ValueError):
        checks.append(label)
    assert counts()==before
initial=envelope()
first=settle(initial)
assert first["paidMinor"]==10000 and first["refundedMinor"]==0 and not first["creditNoteIds"]
assert invoice.payment_state=="paid" and invoice.amount_residual==0
after=counts()
assert settle(initial)==first and counts()==after
checks+=["native_payment_registered_and_reconciled","exact_replay_no_duplicate"]
for key,value in [("companyId",2),("websiteId",2),("mode","live"),("currency","ZAR"),("paidMinor",9999),
    ("disputed",True),("refundedMinor",True),("refundedMinor",-1),("refundedMinor",10001),("accountUserId","clerk:user_other")]:
    v=copy.deepcopy(initial);v["source"][key]=value
    rejects("source_"+key+"_"+str(value),v)
for key,value in [("enabled",False),("journalId",999),("inboundMethodId",outbound.id),("mode","live")]:
    v=copy.deepcopy(initial);v["config"][key]=value
    rejects("config_"+key,v)
v=copy.deepcopy(initial);v["nativeInvoiceId"]=999999
rejects("missing_invoice_never_provisioned",v)
v=copy.deepcopy(initial);v["postingRequestSha256"]="f"*64
rejects("posting_identity_substitution",v)
partial=envelope(123,2,"partial")
part=settle(partial)
assert part["refundedMinor"]==123 and len(part["creditNoteIds"])==len(part["refundPaymentIds"])==1
credit=env["account.move"].browse(part["creditNoteIds"][0])
assert credit.reversed_entry_id==invoice and credit.amount_total==1.23 and credit.payment_state=="paid" and credit.amount_residual==0
after=counts();assert settle(partial)==part and counts()==after
checks+=["partial_credit_native_posted_and_reconciled","partial_replay_no_duplicate"]
rejects("refund_total_cannot_regress",envelope(0,3,"regress"))
rejects("old_source_cannot_replace_current",initial)
rejects("changed_same_version_rejected",envelope(123,2,"same-version-conflict"))
full=envelope(10000,3,"full")
complete=settle(full)
assert complete["refundedMinor"]==10000 and len(complete["creditNoteIds"])==2
credits=env["account.move"].browse(complete["creditNoteIds"])
assert round(sum(credits.mapped("amount_total"))*100)==10000
assert all(c.payment_state=="paid" and c.amount_residual==0 for c in credits)
after=counts();assert settle(full)==complete and counts()==after
checks+=["remaining_full_refund_conserved","full_refund_replay_no_duplicate"]
rejects("native_receivable_unreconciled",full,lambda:env["account.move.line"].browse(invoice.line_ids.filtered(lambda l:l.account_id==receivable).id).remove_move_reconcile())
rejects("bank_configuration_revoked",full,lambda:inbound.write({"payment_account_id":receivable.id}))
rejects("native_credit_website_substitution",full,lambda:credit.write({"website_id":False}))
# Fail after a new native payment is created; savepoint must roll back all payment/move/receipt effects.
new_data=request("SettlementRollback"+str(time.time_ns()))
new_posted=invoke(new_data)
old_data,old_invoice=data,invoice
data=new_data;invoice=env["account.move"].browse(new_posted["nativeInvoiceId"])
value=envelope()
original_method=type(env["account.payment.register"]).action_create_payments
def fail_after_register(self):
    original_method(self)
    raise UserError("Synthetic failure after payment registration")
with patch.object(type(env["account.payment.register"]),"action_create_payments",fail_after_register):
    rejects("payment_creation_failure_rolls_back",value)
assert invoice.payment_state=="not_paid" and invoice.amount_residual==100 and not invoice.x_tngo_creator_settlement_receipt
settle(value)
before_receipt=copy.deepcopy(invoice.x_tngo_creator_settlement_receipt)
original_write=type(env["account.move"]).write
def fail_after_receipt(self,values):
    result=original_write(self,values)
    receipt=values.get("x_tngo_creator_settlement_receipt")
    if isinstance(receipt,dict) and receipt.get("refundedMinor",0)>0:
        raise UserError("Synthetic failure after refund receipt persistence")
    return result
with patch.object(type(env["account.move"]),"write",fail_after_receipt):
    rejects("credit_payment_and_receipt_failure_roll_back",envelope(77,2,"rollback-credit"))
assert not invoice.reversal_move_ids and invoice.x_tngo_creator_settlement_receipt==before_receipt
checks.append("failed_credit_keeps_original_exact_settlement")
data=old_data;invoice=old_invoice
native_payment=env["account.payment"].browse(complete["paymentId"])
rejects("native_payment_reference_substitution",full,lambda:native_payment.write({"memo":"foreign reference"}))
rejects("native_bank_journal_revoked",full,lambda:bank.write({"active":False}))
rejects("duplicate_original_invoice_still_rejected",full,lambda:invoice.copy({"ref":data["reference"],"x_tngo_creator_invoice_id":False}))
admin=env.ref("base.user_admin")
assert settle(full,admin)==complete
checks.append("non_superuser_admin_action")
ordinary=env["res.users"].create({"name":"Synthetic ordinary settlement user","login":"settlement@example.invalid","group_ids":[Command.set([env.ref("base.group_user").id])],"company_id":1,"company_ids":[Command.set([1])]})
try:
    with env.cr.savepoint():settle(full,ordinary)
except Exception:
    checks.append("ordinary_user_denied")
else:raise AssertionError("Ordinary user accepted")
print("TNGO_CREATOR_NATIVE_SETTLEMENT="+json.dumps({"checks":checks,"passed":len(checks),"result":complete,
 "invoiceState":invoice.payment_state,"residualMinor":round(invoice.amount_residual*100),
 "native":"Actual imported XML safe_eval, ORM, PostgreSQL rollback and public accounting methods",
 "source":"Disposable synthetic committed-source envelopes; Worker proof/composition is next",
 "providerDispatch":False,"liveRecords":False}))
env.cr.rollback()
