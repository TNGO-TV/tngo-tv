"""Actual Odoo20 claim/processing actions; Stripe layer explicitly simulated offline."""
from pathlib import Path
# Reuse only synthetic setup/helpers; previous preparation acceptance is not rerun.
setup=Path("/candidate/scripts/acceptance/odoo-checkout-preparation.py").read_text().split('order=make_order("c")')[0]
exec(compile(setup,"checkout-fixture-setup","exec"))
provider.stripe_publishable_key="pk_test_synthetic"
order=make_order("a")
p=payload(order)
prepared=execute(env,act.id,p)
transaction=order.transaction_ids
claim=env.ref("tngo_merchandise_processing_online.claim_test_checkout")
process=env.ref("tngo_merchandise_processing_online.process_test_checkout")
request=dict(transactionId=transaction.id,stripeAccountId="acct_synthetic",stripeCustomerId="cus_synthetic",stripePublishableKey="pk_test_synthetic",preparationSha256=p["requestSha256"])
ctx=dict(CTX,active_model="sale.order",active_id=order.id,active_ids=[order.id],tngo_checkout=p,tngo_processing=request)
assert claim.with_context(**ctx).run()["claimed"]
assert order.x_tngo_checkout_processing==dict(request=request,paymentIntentId=None)
# Provider/customer claim and original native tx must survive any subsequent failed dispatch.
env.cr.commit()
provider_class=type(env["payment.provider"])
original=provider_class._send_api_request
ledger={};calls=[];fail_once=[True]
def simulated(self,method,endpoint,**kwargs):
    assert self.id==provider.id
    calls.append((method,endpoint,copy.deepcopy(kwargs)))
    if (method,endpoint)==("GET","account"):
        return dict(object="account",id="acct_synthetic")
    if (method,endpoint)==("GET","balance"):
        return dict(object="balance",livemode=False)
    if (method,endpoint)==("GET","customers/cus_synthetic"):
        return dict(object="customer",id="cus_synthetic",livemode=False)
    if (method,endpoint)==("POST","payment_intents"):
        key=kwargs["idempotency_key"];data=kwargs["data"]
        if key in ledger:
            assert ledger[key][0]==data
        else:
            ledger[key]=(copy.deepcopy(data),dict(object="payment_intent",id="pi_synthetic",livemode=False,amount=data["amount"],currency="usd",customer=data["customer"],description=data["description"],capture_method="automatic",payment_method_types=["card"],status="requires_payment_method",client_secret="pi_synthetic_secret_private"))
        if fail_once[0]:
            fail_once[0]=False
            raise RuntimeError("SYNTHETIC_PROVIDER_REPLY_LOST")
        return copy.deepcopy(ledger[key][1])
    if (method,endpoint)==("GET","charges/ch_synthetic"):
        intent=next(iter(ledger.values()))[1]
        return dict(object="charge",id="ch_synthetic",livemode=False,customer=intent["customer"],payment_intent=intent["id"],currency="usd",amount=intent["amount"],paid=True,captured=True,status="succeeded",disputed=intent.get("_synthetic_disputed",False),amount_refunded=intent.get("_synthetic_refunded",0))
    if (method,endpoint)==("GET","payment_intents/pi_synthetic"):
        return copy.deepcopy(next(iter(ledger.values()))[1])
    raise AssertionError("Unexpected provider operation")
provider_class._send_api_request=simulated
try:
    try:
        with env.cr.savepoint():
            process.with_context(**ctx).run()
        raise AssertionError("Expected injected lost provider reply")
    except (RuntimeError,ValueError) as error:
        assert "SYNTHETIC_PROVIDER_REPLY_LOST" in str(error),type(error).__name__
    assert not transaction.provider_reference
    assert order.x_tngo_checkout_processing==dict(request=request,paymentIntentId=None)
    result=process.with_context(**ctx).run()
    assert result["paymentIntentId"]=="pi_synthetic" and result["clientSecret"]=="pi_synthetic_secret_private"
    assert transaction.provider_reference=="pi_synthetic"
    assert order.x_tngo_checkout_processing==dict(request=request,paymentIntentId="pi_synthetic")
    assert "secret" not in str(order.x_tngo_checkout_processing).lower()
    assert process.with_context(**ctx).run()==result
    posts=[call for call in calls if call[0]=="POST"]
    assert len(posts)==2 and posts[0]==posts[1] and len(ledger)==1
    assert not any(call[0]=="POST" and call[1]=="customers" for call in calls)
    before=len(calls)
    try:
        with env.cr.savepoint():
            process.with_context(**dict(ctx,tngo_processing=dict(request,stripeCustomerId="cus_changed"))).run()
        raise AssertionError("Changed immutable identity accepted")
    except (UserError,ValueError) as error:
        assert "NOT_CLAIMED" in str(error),type(error).__name__
    assert len(calls)==before
finally:
    provider_class._send_api_request=original
print("TNGO_PROCESSING_NATIVE_RESULT="+json.dumps(dict(nativeClaim=True,nativeProcessing=True,nativeReceiptRollback=True,
    persistedClaimSurvivesLoss=True,retryUsesSameKeyAndParameters=True,oneSimulatedPaymentIntent=True,replayUsesGet=True,
    changedIdentityRejectedBeforeProvider=True,receiptExcludesClientSecret=True,actualProviderRequests=False,
    provenance="Actual pinned Odoo20 ORM/safe_eval and PostgreSQL16; provider method replaced in memory by a synthetic ledger, container network disabled"),sort_keys=True))
