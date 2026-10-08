"""Native XML processing behavior with a simulated Stripe ledger; no external requests."""
import copy
import importlib.util
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace
sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("checkout_fixture",ROOT/"tests/odoo_online_checkout_action_test.py")
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
MODULE=ROOT/"integrations/odoo/online/tngo_merchandise_processing_online"
SOURCES={name:ET.parse(MODULE/("actions/"+name+"_checkout.xml")).find(".//field[@name='code']").text.strip() for name in ("claim","process")}

def fixture():
    f=c.fixture();p=c.payload(f);prepared=c.execute(f,p)
    f.provider.stripe_secret_key="sk_test_synthetic"
    f.provider.stripe_publishable_key="pk_test_synthetic"
    f.provider.capture_manually=False
    f.provider.get_base_url=lambda:"https://tngo-tv.odoo.com"
    f.order.x_tngo_checkout_processing=False
    f.calls=[];f.ledger={};f.lost_reply=False;f.fail_persist=False
    f.account="acct_synthetic";f.customer="cus_synthetic";f.balance_live=False;f.change_intent=lambda intent:None
    f.processing=dict(transactionId=prepared["transactionId"],stripeAccountId=f.account,stripeCustomerId=f.customer,stripePublishableKey=f.provider.stripe_publishable_key,preparationSha256=p["requestSha256"])
    f.payload=p
    tx=f.order.transaction_ids[0];tx.create_date=f.now
    c.legacy.Record.with_context=lambda row,**context:row
    def send(method,endpoint,**kwargs):
        f.calls.append((method,endpoint,copy.deepcopy(kwargs)))
        if (method,endpoint)==("GET","account"):
            return dict(object="account",id=f.account)
        if (method,endpoint)==("GET","balance"):
            return dict(object="balance",livemode=f.balance_live)
        if method=="GET" and endpoint.startswith("customers/"):
            return dict(object="customer",id=f.customer,livemode=False)
        if method=="POST" and endpoint=="payment_intents":
            key=kwargs["idempotency_key"];data=kwargs["data"]
            if key in f.ledger:
                assert f.ledger[key][0]==data,"Provider rejects changed idempotent parameters"
            else:
                f.ledger[key]=(copy.deepcopy(data),dict(object="payment_intent",id="pi_synthetic",livemode=False,amount=data["amount"],currency="usd",customer=data["customer"],description=data["description"],capture_method="automatic",payment_method_types=["card"],status="requires_payment_method",client_secret="pi_synthetic_secret_private"))
            if f.lost_reply:
                f.lost_reply=False
                raise RuntimeError("SYNTHETIC_PROVIDER_REPLY_LOST")
            intent=copy.deepcopy(f.ledger[key][1]);f.change_intent(intent);return intent
        if method=="GET" and endpoint=="payment_intents/pi_synthetic":
            intent=copy.deepcopy(next(iter(f.ledger.values()))[1]);f.change_intent(intent);return intent
        raise AssertionError("Unexpected native provider call: "+str((method,endpoint)))
    tx._send_api_request=send
    return f

def execute(f,name,processing=None):
    env=c.Environment(f,copy.deepcopy(f.payload),{"tngo_processing":copy.deepcopy(processing or f.processing)})
    scope=dict(env=env,user=env.user,record=f.order,records=c.legacy.Records([f.order]),UserError=c.legacy.UserError,
        datetime=SimpleNamespace(datetime=SimpleNamespace(utcnow=lambda:f.now)))
    original=copy.deepcopy(f.order.__dict__)
    normal=c.legacy.Record.write
    def write(row,values):
        if f.fail_persist and name=="process" and "x_tngo_checkout_processing" in values:
            raise RuntimeError("SYNTHETIC_RECEIPT_WRITE_FAILED")
        normal(row,values)
    c.legacy.Record.write=write
    try:
        exec(compile(SOURCES[name],"online-processing.xml","exec"),scope)
        return scope["action"]
    except Exception:
        f.order.__dict__.clear();f.order.__dict__.update(original)
        raise
    finally:
        c.legacy.Record.write=normal

class ProcessingTests(unittest.TestCase):
    def test_claim_is_durable_exact_replay_without_provider_calls(self):
        f=fixture();first=execute(f,"claim")
        self.assertTrue(first["claimed"]);self.assertEqual(execute(f,"claim"),first)
        self.assertEqual(f.calls,[])
        self.assertEqual(f.order.x_tngo_checkout_processing,{"request":f.processing,"paymentIntentId":None})

    def test_unclaimed_dispatch_never_contacts_provider(self):
        f=fixture()
        with self.assertRaisesRegex(c.legacy.UserError,"NOT_CLAIMED"):
            execute(f,"process")
        self.assertEqual(f.calls,[])

    def test_success_then_replay_gets_same_intent_without_second_post(self):
        f=fixture();execute(f,"claim")
        result=execute(f,"process")
        self.assertEqual(result["paymentIntentId"],"pi_synthetic")
        self.assertEqual(execute(f,"process"),result)
        self.assertEqual(sum(call[0]=="POST" for call in f.calls),1)
        self.assertEqual(len(f.ledger),1)
        self.assertEqual(f.order.transaction_ids[0].provider_reference,"pi_synthetic")
        self.assertNotIn("secret",str(f.order.x_tngo_checkout_processing).lower())
        self.assertFalse(any(call[0]=="POST" and call[1]=="customers" for call in f.calls))

    def test_provider_reply_loss_reuses_same_key_and_single_intent(self):
        f=fixture();execute(f,"claim");f.lost_reply=True
        with self.assertRaisesRegex(RuntimeError,"REPLY_LOST"):
            execute(f,"process")
        self.assertIsNone(f.order.x_tngo_checkout_processing["paymentIntentId"])
        self.assertFalse(f.order.transaction_ids[0].provider_reference)
        self.assertEqual(execute(f,"process")["paymentIntentId"],"pi_synthetic")
        posts=[call for call in f.calls if call[0]=="POST"]
        self.assertEqual(len(posts),2);self.assertEqual(posts[0],posts[1]);self.assertEqual(len(f.ledger),1)

    def test_native_receipt_failure_rolls_back_then_recovers_same_provider_effect(self):
        f=fixture();execute(f,"claim");f.fail_persist=True
        with self.assertRaisesRegex(RuntimeError,"WRITE_FAILED"):
            execute(f,"process")
        self.assertFalse(f.order.transaction_ids[0].provider_reference)
        f.fail_persist=False
        self.assertEqual(execute(f,"process")["paymentIntentId"],"pi_synthetic")
        self.assertEqual(len(f.ledger),1)

    def test_identity_changes_cannot_reclaim_or_dispatch(self):
        for field,value in (("stripeAccountId","acct_foreign"),("stripeCustomerId","cus_foreign"),("preparationSha256","b"*64),("transactionId",999),("stripePublishableKey","pk_test_changed")):
            for action in ("claim","process"):
                f=fixture();execute(f,"claim");changed=dict(f.processing,**{field:value})
                with self.assertRaises(c.legacy.UserError):
                    execute(f,action,changed)
                self.assertEqual(f.calls,[])

    def test_live_or_wrong_native_keys_never_contact_provider(self):
        for change in (lambda f:setattr(f.provider,"stripe_secret_key","sk_live_forbidden"),
            lambda f:setattr(f.provider,"stripe_publishable_key","pk_live_forbidden"),lambda f:setattr(f.provider,"capture_manually",True),lambda f:setattr(f.provider,"is_live",True)):
            f=fixture();execute(f,"claim");change(f)
            with self.assertRaises(c.legacy.UserError):
                execute(f,"process")
            self.assertEqual(f.calls,[])

    def test_provider_account_or_live_proof_blocks_post(self):
        for change in (lambda f:setattr(f,"account","acct_foreign"),lambda f:setattr(f,"balance_live",True),lambda f:setattr(f,"customer","cus_foreign")):
            f=fixture();execute(f,"claim");change(f)
            with self.assertRaisesRegex(c.legacy.UserError,"PROOF_INVALID"):
                execute(f,"process")
            self.assertFalse(any(call[0]=="POST" for call in f.calls))

    def test_creation_retry_window_uses_native_immutable_create_date(self):
        for hours in (-1,21):
            f=fixture();execute(f,"claim")
            from datetime import timedelta
            f.order.transaction_ids[0].create_date=f.now-timedelta(hours=hours)
            with self.assertRaisesRegex(c.legacy.UserError,"MANUAL_RECOVERY"):
                execute(f,"process")
            self.assertFalse(any(call[0]=="POST" for call in f.calls))

    def test_existing_intent_can_be_observed_after_creation_window(self):
        from datetime import timedelta
        f=fixture();execute(f,"claim");execute(f,"process")
        f.now+=timedelta(days=3)
        self.assertEqual(execute(f,"process")["paymentIntentId"],"pi_synthetic")
        self.assertEqual(sum(call[0]=="POST" for call in f.calls),1)

    def test_mismatched_provider_result_never_stores_or_exposes_secret(self):
        for field,value in (("livemode",True),("amount",1),("customer","cus_foreign"),("description","foreign"),("capture_method","manual"),("payment_method_types",["card","link"]),("status","canceled"),("client_secret","foreign_secret")):
            f=fixture();execute(f,"claim");f.change_intent=lambda intent:intent.update({field:value})
            with self.assertRaisesRegex(c.legacy.UserError,"UNVERIFIED"):
                execute(f,"process")
            self.assertFalse(f.order.transaction_ids[0].provider_reference)
            self.assertIsNone(f.order.x_tngo_checkout_processing["paymentIntentId"])

    def test_native_preparation_guards_remain_in_both_actions(self):
        prefix=c.ACTION[:c.ACTION.rindex('else:\n    if order.state not in ("draft", "sent")')]
        for source in SOURCES.values():
            self.assertTrue(source.startswith(prefix))
            self.assertNotIn('env["payment.transaction"].create',source)
        f=fixture();f.order.x_tngo_checkout_preparation=False
        for action in ("claim","process"):
            with self.assertRaisesRegex(c.legacy.UserError,"NOT_PREPARED"):
                execute(f,action)
            self.assertEqual(f.calls,[])

if __name__=="__main__":
    unittest.main(verbosity=2)
