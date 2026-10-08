"""Actual Odoo recording/rollback and scoped payment processor; provider explicitly simulated."""
from pathlib import Path
setup=Path("/candidate/scripts/acceptance/odoo-checkout-processing.py").read_text().split('provider_class._send_api_request=simulated')[0]
exec(compile(setup,"processing-fixture-setup","exec"))
fail_once[0]=False
provider_class._send_api_request=simulated
try:
    processed=process.with_context(**ctx).run()
    intent=next(iter(ledger.values()))[1]
    intent.update(status="succeeded",amount_received=p["expected"]["totalMinor"],latest_charge="ch_synthetic",
        payment_method={"id":"pm_synthetic","type":"card","card":{"brand":"visa","last4":"4242"}})
    recording=dict(paymentIntentId="pi_synthetic",status="succeeded",amountReceived=p["expected"]["totalMinor"],latestCharge="ch_synthetic",paymentMethodId="pm_synthetic")
    action=env.ref("tngo_merchandise_completion_online.record_test_checkout").with_context(**dict(ctx,tngo_recording=recording))
    pending=lambda:env["payment.data"].search([("transaction_id","=",transaction.id)])
    assert not pending()
    for flag,value in (("_synthetic_disputed",True),("_synthetic_refunded",100)):
        intent[flag]=value
        try:
            with env.cr.savepoint():
                action.run()
            raise AssertionError("Unverified charge unexpectedly recorded")
        except (UserError,ValueError) as error:
            assert "NATIVE_CHECKOUT_CHARGE_UNVERIFIED" in str(error),type(error).__name__
        assert not pending() and not order.x_tngo_checkout_recording
        intent.pop(flag)
    order_class=type(env["sale.order"]);original_write=order_class.write
    def fail_receipt(self,values):
        if self.id==order.id and "x_tngo_checkout_recording" in values:
            raise RuntimeError("SYNTHETIC_RECORD_RECEIPT_FAILURE")
        return original_write(self,values)
    order_class.write=fail_receipt
    try:
        try:
            with env.cr.savepoint():
                action.run()
            raise AssertionError("Expected receipt failure")
        except (RuntimeError,ValueError) as error:
            assert "SYNTHETIC_RECORD_RECEIPT_FAILURE" in str(error),type(error).__name__
    finally:
        order_class.write=original_write
    assert not pending() and not order.x_tngo_checkout_recording
    first=action.run()
    assert first["recorded"] and first["nativeState"]=="draft"
    event=pending();assert len(event)==1
    assert "client_secret" not in str(event.payload) and "4242" not in str(event.payload)
    assert action.run()==first and len(pending())==1
    # Only in this disposable test: execute the real processor for exactly this queued
    # transaction while it is already locked, without running any global cron/postprocessor.
    transaction.with_context(payment_safe_write=True)._process(event.payload)
    transaction.invalidate_recordset()
    assert transaction.state=="done",transaction.state
    assert transaction.payment_method_id==method or transaction.payment_method_id.primary_payment_method_id==method
    replay=action.run();assert replay["nativeState"]=="done" and len(pending())==1
    assert sum(call[0]=="POST" for call in calls)==1
    result=dict(nativeDisputeAndRefundRejected=True,nativeRecord=True,nativeQueueRollback=True,exactEventDeduplicated=True,queueExcludesClientSecretAndCardDetails=True,
        recordsBeforeNativeProcessingAsDraft=True,scopedActualNativeProcessorDone=True,nativeCardBrandReplay=True,
        globalProcessorInvoked=False,actualProviderRequests=False,nativeAccountingPostprocessingAccepted=False,
        provenance="Actual pinned Odoo20 ORM/safe_eval/payment.data and scoped native _process in synthetic PostgreSQL16; Stripe layer mocked, network disabled")
finally:
    provider_class._send_api_request=original
print("TNGO_COMPLETION_NATIVE_RESULT="+json.dumps(result,sort_keys=True))
