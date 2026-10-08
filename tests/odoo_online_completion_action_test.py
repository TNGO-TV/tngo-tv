"""Actual recording XML with fixture provider reads; native integration tested separately."""
import copy
import importlib.util
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("processing_fixture",ROOT/"tests/odoo_online_processing_action_test.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
c=p.c
CODE=ET.parse(ROOT/"integrations/odoo/online/tngo_merchandise_completion_online/actions/record_checkout.xml").find(".//field[@name='code']").text.strip()
def fixture():
    f=p.fixture();p.execute(f,"claim");p.execute(f,"process")
    f.order.x_tngo_checkout_recording=False;f.queue=[];f.fail_record_receipt=False
    tx=f.order.transaction_ids[0];tx.tokenize=False
    tx._record=lambda data:f.queue.append(copy.deepcopy(data))
    f.intent=next(iter(f.ledger.values()))[1]
    f.intent.update(status="succeeded",amount_received=5400,latest_charge="ch_synthetic",payment_method={"id":"pm_synthetic","type":"card","card":{"brand":"visa","last4":"4242"}})
    f.observation=dict(paymentIntentId="pi_synthetic",status="succeeded",amountReceived=5400,latestCharge="ch_synthetic",paymentMethodId="pm_synthetic")
    f.charge=dict(object="charge",id="ch_synthetic",livemode=False,customer="cus_synthetic",payment_intent="pi_synthetic",currency="usd",amount=5400,paid=True,captured=True,status="succeeded",disputed=False,amount_refunded=0)
    original_send=tx._send_api_request
    def send(method,endpoint,**kwargs):
        if (method,endpoint)==("GET","charges/ch_synthetic"):
            f.calls.append((method,endpoint,copy.deepcopy(kwargs)))
            return copy.deepcopy(f.charge)
        return original_send(method,endpoint,**kwargs)
    tx._send_api_request=send
    f.calls=[]
    return f

def execute(f):
    env=c.Environment(f,copy.deepcopy(f.payload),{"tngo_processing":copy.deepcopy(f.processing),"tngo_recording":copy.deepcopy(f.observation)})
    scope=dict(env=env,user=env.user,record=f.order,records=c.legacy.Records([f.order]),UserError=c.legacy.UserError)
    original=copy.deepcopy(f.order.__dict__);queued=copy.deepcopy(f.queue);normal=c.legacy.Record.write
    def write(row,values):
        if f.fail_record_receipt and "x_tngo_checkout_recording" in values:
            raise RuntimeError("SYNTHETIC_RECORD_RECEIPT_LOST")
        normal(row,values)
    c.legacy.Record.write=write
    try:
        exec(compile(CODE,"record-checkout.xml","exec"),scope)
        return scope["action"]
    except Exception:
        f.order.__dict__.clear();f.order.__dict__.update(original);f.queue[:]=queued
        raise
    finally:
        c.legacy.Record.write=normal

class CompletionTests(unittest.TestCase):
    def test_queue_once_exact_replay_and_still_native_draft(self):
        f=fixture();result=execute(f)
        self.assertTrue(result["recorded"]);self.assertEqual(result["nativeState"],"draft")
        self.assertEqual(execute(f),result);self.assertEqual(len(f.queue),1)
        self.assertFalse(any(call[0]=="POST" for call in f.calls))
        text=str(f.queue);self.assertNotIn("secret",text);self.assertNotIn("4242",text)
        self.assertEqual(f.queue[0]["payment_method"],dict(id="pm_synthetic",type="card",card={"brand":"visa"}))

    def test_record_receipt_failure_rolls_back_queue_and_allows_one_retry(self):
        f=fixture();f.fail_record_receipt=True
        with self.assertRaisesRegex(RuntimeError,"RECEIPT_LOST"):
            execute(f)
        self.assertEqual(f.queue,[]);self.assertFalse(f.order.x_tngo_checkout_recording)
        f.fail_record_receipt=False;execute(f);self.assertEqual(len(f.queue),1)

    def test_native_card_brand_refinement_and_done_replay_do_not_requeue(self):
        f=fixture();execute(f);tx=f.order.transaction_ids[0]
        tx.state="done";tx.payment_method_id=c.legacy.Record(45,primary_payment_method_id=f.method,provider_id=f.provider)
        self.assertEqual(execute(f)["nativeState"],"done");self.assertEqual(len(f.queue),1)

    def test_observed_drift_or_wrong_payment_method_rejects_before_record(self):
        for mutate in (lambda f:f.observation.update(amountReceived=1),lambda f:f.observation.update(paymentMethodId="pm_foreign"),
            lambda f:f.intent.update(amount_received=1),lambda f:f.intent.update(customer="cus_foreign"),
            lambda f:f.intent["payment_method"].update(type="other"),lambda f:f.intent.update(status="requires_payment_method")):
            f=fixture();mutate(f)
            with self.assertRaises(c.legacy.UserError):execute(f)
            self.assertEqual(f.queue,[])

    def test_processing_to_succeeded_records_each_exact_event_once(self):
        f=fixture();f.intent.update(status="processing",amount_received=0,latest_charge=None)
        f.observation.update(status="processing",amountReceived=0,latestCharge=None)
        execute(f);execute(f);self.assertEqual(len(f.queue),1)
        f.intent.update(status="succeeded",amount_received=5400,latest_charge="ch_synthetic")
        f.observation.update(status="succeeded",amountReceived=5400,latestCharge="ch_synthetic")
        execute(f);execute(f);self.assertEqual(len(f.queue),2)
        f.intent.update(status="processing",amount_received=0,latest_charge=None)
        f.observation.update(status="processing",amountReceived=0,latestCharge=None)
        with self.assertRaisesRegex(c.legacy.UserError,"CONFLICT"):execute(f)
        self.assertEqual(len(f.queue),2)

    def test_native_dispute_refund_uncaptured_or_mismatched_charge_blocks_recording(self):
        for field,value in (("disputed",True),("amount_refunded",100),("captured",False),("paid",False),("payment_intent","pi_foreign"),("customer","cus_foreign"),("amount",1),("livemode",True)):
            f=fixture();f.charge[field]=value
            with self.assertRaisesRegex(c.legacy.UserError,"CHARGE_UNVERIFIED"):
                execute(f)
            self.assertEqual(f.queue,[])
            self.assertFalse(f.order.x_tngo_checkout_recording)

    def test_tokenization_or_missing_processing_reference_rejects(self):
        for mutate in (lambda f:setattr(f.order.transaction_ids[0],"tokenize",True),lambda f:f.order.x_tngo_checkout_processing.update(paymentIntentId=None)):
            f=fixture();mutate(f)
            with self.assertRaisesRegex(c.legacy.UserError,"NOT_READY"):execute(f)
            self.assertEqual(f.queue,[])

    def test_no_global_processor_direct_success_or_external_write_in_source(self):
        import ast
        calls=[node for node in ast.walk(ast.parse(CODE)) if isinstance(node,ast.Call)]
        attrs=[node.func.attr for node in calls if isinstance(node.func,ast.Attribute)]
        self.assertIn("_record",attrs)
        for forbidden in ("_run_processing","_process","_set_done","_set_authorized","sudo"):
            self.assertNotIn(forbidden,attrs)
        for node in calls:
            if isinstance(node.func,ast.Attribute) and node.func.attr=="_send_api_request":
                self.assertEqual(node.args[0].value,"GET")

if __name__=="__main__":unittest.main(verbosity=2)
