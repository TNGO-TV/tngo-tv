"""Actual private refund actions, commits, rollback, locking; synthetic provider only."""
from pathlib import Path
exec(compile(Path("/candidate/scripts/acceptance/odoo-checkout-accounting.py").read_text(),"native-accounting-fixture","exec"))
env.cr.commit();env.cr.rollback();env.invalidate_all()
invoice=invoices
claim_action=env.ref("tngo_merchandise_refund_online.claim_test_refund")
process_action=env.ref("tngo_merchandise_refund_online.process_test_refund")
expected=dict(nativeOrderId=order.id,partnerId=partner.id,transactionId=transaction.id,invoiceId=invoice.id,providerId=provider.id,paymentIntentId="pi_synthetic",chargeId="ch_synthetic",stripeAccountId="acct_synthetic",stripeCustomerId="cus_synthetic",amountMinor=1000,parentAmountMinor=p["expected"]["totalMinor"],parentReference=transaction.reference,priorRefunds=[],currency="USD",companyId=1,websiteId=1,operationKey=transaction.reference.replace(":checkout:",":refund:")+":"+sha(RUN_ID),mode="test")
request=dict(expected=expected,requestSha256=sha(dict(sorted(expected.items()))))
claimed_ids={}
def invoke(scope,aid,req=request):
    context=dict(CTX,active_model="sale.order",active_id=order.id,active_ids=[order.id],tngo_refund=copy.deepcopy(req))
    if aid==process_action.id:context["tngo_refund_transaction_id"]=claimed_ids.get(req["requestSha256"],claimed_ids.get(request["requestSha256"],0))
    result=scope["ir.actions.server"].browse(aid).with_context(**context).run()
    if aid==claim_action.id:claimed_ids[req["requestSha256"]]=result["refundTransactionId"]
    return result
refund_ledger={};refund_calls=[];lost=[False];bad=[None];history_hidden=[True];history_extra=[None];new_status=["pending"]
def simulated_refund(self,method,endpoint,**kwargs):
    assert self.id==provider.id
    refund_calls.append((method,endpoint,copy.deepcopy(kwargs)))
    if (method,endpoint)==("GET","account"):return dict(object="account",id="acct_synthetic")
    if (method,endpoint)==("GET","balance"):return dict(object="balance",livemode=False)
    if (method,endpoint)==("GET","payment_intents/pi_synthetic"):return copy.deepcopy(intent)
    if (method,endpoint)==("GET","charges/ch_synthetic"):
        return dict(object="charge",id="ch_synthetic",livemode=False,customer="cus_synthetic",payment_intent="pi_synthetic",currency="usd",amount=expected["parentAmountMinor"],paid=True,captured=True,status="succeeded",disputed=False,amount_refunded=sum(v[1]["amount"] for v in refund_ledger.values() if v[1]["status"]=="succeeded"))
    if (method,endpoint)==("GET","refunds"):
        assert kwargs["params"]==dict(charge="ch_synthetic",limit=21)
        items=[] if history_hidden[0] else [copy.deepcopy(v[1]) for v in refund_ledger.values()]
        if history_extra[0]:items.append(history_extra[0])
        return dict(object="list",has_more=False,data=items)
    if (method,endpoint)==("POST","refunds"):
        key=kwargs["idempotency_key"];data=kwargs["data"]
        assert key.startswith("tngo:refund:") and len(key)<255
        assert set(data)=={"payment_intent","amount","metadata[tngo_request_sha256]"} and data["payment_intent"]=="pi_synthetic"
        if key in refund_ledger:assert refund_ledger[key][0]==data
        else:refund_ledger[key]=(copy.deepcopy(data),dict(object="refund",id="re_synthetic"+str(len(refund_ledger)+1),charge="ch_synthetic",payment_intent="pi_synthetic",currency="usd",amount=data["amount"],status=new_status[0],metadata={"tngo_request_sha256":data["metadata[tngo_request_sha256]"]}))
        if lost[0]:lost[0]=False;raise RuntimeError("SYNTHETIC_REFUND_REPLY_LOST")
        response=copy.deepcopy(refund_ledger[key][1])
    elif method=="GET" and endpoint.startswith("refunds/"):
        response=copy.deepcopy(next(v[1] for v in refund_ledger.values() if endpoint=="refunds/"+v[1]["id"]))
    else:raise AssertionError("Unexpected operation "+endpoint)
    if bad[0]:response[bad[0][0]]=bad[0][1]
    return response
provider_class._send_api_request=simulated_refund
order_class._send_order_confirmation_mail=lambda self:None
try:
    # Same-transaction claim cannot dispatch, even when the claim was inserted in a savepoint.
    with env.cr.savepoint():first=invoke(env,claim_action.id)
    assert invoke(env,claim_action.id)==first
    child=env["payment.transaction"].browse(first["refundTransactionId"])
    try:
        with env.cr.savepoint():invoke(env,process_action.id)
        raise AssertionError("Uncommitted claim dispatched")
    except (UserError,ValueError) as error:assert "CLAIM_COMMIT_REQUIRED" in str(error),str(error)
    assert refund_calls==[] and child.state=="draft" and not child.provider_reference
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    claimed_ids[request["requestSha256"]]=child.id+99999
    try:
        with env.cr.savepoint():invoke(env,process_action.id)
        raise AssertionError("Substituted claimed child accepted")
    except (UserError,ValueError) as error:assert "CHILD_CHANGED" in str(error),str(error)
    claimed_ids[request["requestSha256"]]=child.id
    assert refund_calls==[]
    # Reviewed identity/amount/invoice cannot be replaced under an existing operation.
    for field,value in (("amountMinor",999),("invoiceId",invoice.id+99999),("transactionId",transaction.id+99999),("stripeCustomerId","cus_foreign"),("chargeId","ch_foreign")):
        changed=copy.deepcopy(request);changed["expected"][field]=value;changed["requestSha256"]=sha(dict(sorted(changed["expected"].items())))
        before=len(refund_calls)
        try:
            with env.cr.savepoint():invoke(env,process_action.id,changed)
            raise AssertionError("Changed review accepted")
        except (UserError,ValueError):pass
        assert len(refund_calls)==before
    changed=copy.deepcopy(request);changed["expected"]["operationKey"]=expected["operationKey"][:-64]+sha("replacement");changed["requestSha256"]=sha(dict(sorted(changed["expected"].items())))
    try:
        with env.cr.savepoint():invoke(env,claim_action.id,changed)
        raise AssertionError("Replacement intent accepted over unresolved refund")
    except (UserError,ValueError) as error:assert "PRIOR_CHANGED" in str(error),str(error)
    history_extra[0]=dict(object="refund",id="re_unreviewed",charge="ch_synthetic",payment_intent="pi_synthetic",amount=1000,currency="usd",status="pending",metadata={})
    before_posts=len([c for c in refund_calls if c[0]=="POST"])
    try:
        with env.cr.savepoint():invoke(env,process_action.id)
        raise AssertionError("Unreviewed external refund accepted")
    except (UserError,ValueError) as error:assert "HISTORY_UNVERIFIED" in str(error),str(error)
    assert len([c for c in refund_calls if c[0]=="POST"])==before_posts
    history_extra[0]=None
    # Provider accepted the effect but its reply was lost; committed claim remains recoverable.
    lost[0]=True
    try:
        with env.cr.savepoint():invoke(env,process_action.id)
        raise AssertionError("Expected lost reply")
    except (RuntimeError,ValueError) as error:assert "SYNTHETIC_REFUND_REPLY_LOST" in str(error),str(error)
    assert len(refund_ledger)==1 and not child.provider_reference and not env["payment.data"].search([("transaction_id","=",child.id)])
    assert invoke(env,claim_action.id)==first
    # Force receipt failure after native event creation: event and provider reference roll back.
    original_write=order_class.write
    def fail_receipt(self,values):
        if self.id==order.id and "x_tngo_refund_claims" in values:raise RuntimeError("SYNTHETIC_REFUND_RECEIPT_LOST")
        return original_write(self,values)
    order_class.write=fail_receipt
    try:
        try:
            with env.cr.savepoint():invoke(env,process_action.id)
            raise AssertionError("Expected receipt failure")
        except (RuntimeError,ValueError) as error:assert "SYNTHETIC_REFUND_RECEIPT_LOST" in str(error),str(error)
    finally:order_class.write=original_write
    assert len(refund_ledger)==1 and not child.provider_reference and not env["payment.data"].search([("transaction_id","=",child.id)])
    # A forged response also rolls back local state without issuing a new provider intent.
    for mutation in (("amount",1),("charge","ch_foreign"),("payment_intent","pi_foreign"),("metadata",{})):
        bad[0]=mutation
        try:
            with env.cr.savepoint():invoke(env,process_action.id)
            raise AssertionError("Forged provider response accepted")
        except (UserError,ValueError) as error:assert "RESPONSE_UNVERIFIED" in str(error),str(error)
    bad[0]=None
    pending=invoke(env,process_action.id)
    assert pending["status"]=="pending" and len(refund_ledger)==1
    posts=[c for c in refund_calls if c[0]=="POST"]
    assert len(posts)>=3 and all(c==posts[0] for c in posts)
    events=env["payment.data"].search([("transaction_id","=",child.id)])
    assert len(events)==1
    child.with_context(payment_safe_write=True)._process(events.payload)
    assert child.state=="pending"
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    assert invoke(env,process_action.id)["status"]=="pending"
    assert len(env["payment.data"].search([("transaction_id","=",child.id)]))==1
    next(iter(refund_ledger.values()))[1]["status"]="succeeded"
    completed=invoke(env,process_action.id)
    assert completed["refundId"]==pending["refundId"] and completed["status"]=="succeeded"
    events=env["payment.data"].search([("transaction_id","=",child.id)],order="id")
    assert len(events)==2
    child.with_context(payment_safe_write=True)._process(events[-1].payload)
    child.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert child.state=="done" and child.payment_id.payment_type=="outbound" and child.payment_id.amount==10
    assert not child.invoice_ids and order.invoice_ids==invoice
    first_payment=child.payment_id.id
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    assert invoke(env,process_action.id)["nativeState"]=="done"
    child.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert child.payment_id.id==first_payment and len([c for c in refund_calls if c[0]=="POST"])==len(posts)
    # Exact order-first NOWAIT lock contention in separate PostgreSQL transactions.
    second=copy.deepcopy(request);second["expected"]["operationKey"]=expected["operationKey"][:-64]+sha("second"+RUN_ID);second["expected"]["priorRefunds"]=[[child.id,completed["refundId"],1000]];second["requestSha256"]=sha(dict(sorted(second["expected"].items())))
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    held=threading.Event();release=threading.Event();out={}
    def worker():
        try:
            with env.registry.cursor() as cr:
                scope=Environment(cr,1,CTX);out["claim"]=invoke(scope,claim_action.id,second);held.set();assert release.wait(10);cr.commit()
        except Exception as error:out["error"]=str(error);held.set()
    thread=threading.Thread(target=worker);thread.start();assert held.wait(10)
    assert "error" not in out,out
    try:
        with env.registry.cursor() as cr:
            try:invoke(Environment(cr,1,CTX),claim_action.id,second);raise AssertionError("Concurrent lock was not enforced")
            except Exception as error:
                assert type(error).__name__ in ("LockError", "SerializationFailure") or "LockError" in str(error),str(error)
    finally:release.set();thread.join(10)
    assert not thread.is_alive() and "error" not in out,out
    env.cr.rollback();env.invalidate_all()
    assert invoke(env,claim_action.id,second)==out["claim"]
    second_child=env["payment.transaction"].browse(out["claim"]["refundTransactionId"])
    # A succeeded refund with a lost reply is recovered by exact fingerprint from bounded history.
    history_hidden[0]=False;new_status[0]="succeeded";lost[0]=True
    before_posts=len([c for c in refund_calls if c[0]=="POST"])
    try:
        with env.cr.savepoint():invoke(env,process_action.id,second)
        raise AssertionError("Expected lost succeeded reply")
    except (RuntimeError,ValueError) as error:assert "SYNTHETIC_REFUND_REPLY_LOST" in str(error),str(error)
    assert len(refund_ledger)==2 and len([c for c in refund_calls if c[0]=="POST"])==before_posts+1
    recovered=invoke(env,process_action.id,second)
    assert recovered["status"]=="succeeded" and len([c for c in refund_calls if c[0]=="POST"])==before_posts+1
    event=env["payment.data"].search([("transaction_id","=",second_child.id)])
    assert len(event)==1
    second_child.with_context(payment_safe_write=True)._process(event.payload)
    second_child.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert second_child.state=="done"
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    # Concurrent process calls use the same first native lock and cannot double-dispatch.
    held.clear();release.clear();out={}
    def process_worker():
        try:
            with env.registry.cursor() as cr:
                scope=Environment(cr,1,CTX);out["result"]=invoke(scope,process_action.id,second);held.set();assert release.wait(10);cr.commit()
        except Exception as error:out["error"]=str(error);held.set()
    thread=threading.Thread(target=process_worker);thread.start();assert held.wait(10)
    assert "error" not in out,out
    try:
        with env.registry.cursor() as cr:
            try:invoke(Environment(cr,1,CTX),process_action.id,second);raise AssertionError("Concurrent process lock was not enforced")
            except Exception as error:assert type(error).__name__ in ("LockError", "SerializationFailure") or "LockError" in str(error),str(error)
    finally:release.set();thread.join(10)
    assert not thread.is_alive() and "error" not in out,out
    env.cr.rollback();env.invalidate_all()
    assert invoke(env,process_action.id,second)==out["result"]
    # Saved provider IDs remain read-only after the create/recovery cutoff.
    env.cr.execute("UPDATE payment_transaction SET create_date = NOW() AT TIME ZONE 'UTC' - INTERVAL '21 hours' WHERE id = %s",[second_child.id]);env.cr.commit();env.cr.rollback();env.invalidate_all()
    assert invoke(env,process_action.id,second)["refundId"]==recovered["refundId"]
    assert len([c for c in refund_calls if c[0]=="POST"])==before_posts+1
    # A different claimed intent with no provider receipt must stop after the cutoff.
    third=copy.deepcopy(second);third["expected"]["operationKey"]=expected["operationKey"][:-64]+sha("third"+RUN_ID);third["expected"]["priorRefunds"].append([second_child.id,recovered["refundId"],1000]);third["requestSha256"]=sha(dict(sorted(third["expected"].items())))
    third_claim=invoke(env,claim_action.id,third)
    env.cr.execute("UPDATE payment_transaction SET create_date = NOW() AT TIME ZONE 'UTC' - INTERVAL '21 hours' WHERE id = %s",[third_claim["refundTransactionId"]]);env.cr.commit();env.cr.rollback();env.invalidate_all()
    try:
        with env.cr.savepoint():invoke(env,process_action.id,third)
        raise AssertionError("Expired intent dispatched")
    except (UserError,ValueError) as error:assert "MANUAL_RECOVERY_REQUIRED" in str(error),str(error)
    assert len([c for c in refund_calls if c[0]=="POST"])==before_posts+1 and len(refund_ledger)==2
    result=dict(nativeClaimCommittedBeforeProvider=True,subtransactionCommitGuardPassed=True,nativeDuplicateClaimSingleChild=True,concurrentClaimLockAndReplayPassed=True,lostProviderReplySameIdempotencyKey=True,lostReceiptRollsBackQueue=True,oneSimulatedRefundPerIntent=True,simulatedRefundCount=2,succeededLostReplyRecoveredWithoutPost=True,concurrentProcessLockAndReplayPassed=True,storedIdAfterCutoffGetOnly=True,reviewSubstitutionsRejected=True,exactClaimChildBindingPassed=True,providerSubstitutionsRejected=True,unreviewedExternalRefundBlocksDispatch=True,pendingToSucceededEventsDeduplicated=True,storedRefundReplayGetOnly=True,expiredUncertainIntentNoDispatch=True,nativeRefundProcessed=True,automaticCreditNoteCreated=False,actualProviderRequests=False,productionConfigChanged=False,browserAccepted=False)
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
print("TNGO_REFUND_PRIMITIVE_RESULT="+json.dumps(result,sort_keys=True))
