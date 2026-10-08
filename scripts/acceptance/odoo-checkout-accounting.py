"""Synthetic native accounting acceptance; no production config or communications."""
from pathlib import Path
setup=Path("/candidate/scripts/acceptance/odoo-checkout-processing.py").read_text().split('provider_class._send_api_request=simulated')[0]
exec(compile(setup,"processing-fixture-setup","exec"))
fail_once[0]=False
provider_class._send_api_request=simulated
order_class=type(env["sale.order"])
original_confirmation=order_class._send_order_confirmation_mail
# Only outbound communication is stubbed. Order/invoice/payment posting stays native.
order_class._send_order_confirmation_mail=lambda self:None
try:
    process.with_context(**ctx).run()
    intent=next(iter(ledger.values()))[1]
    intent.update(status="succeeded",amount_received=p["expected"]["totalMinor"],latest_charge="ch_synthetic",
        payment_method={"id":"pm_synthetic","type":"card","card":{"brand":"visa"}})
    observation=dict(paymentIntentId="pi_synthetic",status="succeeded",amountReceived=p["expected"]["totalMinor"],latestCharge="ch_synthetic",paymentMethodId="pm_synthetic")
    recorded=env.ref("tngo_merchandise_completion_online.record_test_checkout").with_context(**dict(ctx,tngo_recording=observation)).run()
    assert recorded["nativeState"]=="draft"
    event=env["payment.data"].search([("transaction_id","=",transaction.id)])
    assert len(event)==1
    transaction.with_context(payment_safe_write=True)._process(event.payload)
    assert transaction.state=="done"
    # Explicit synthetic fixture configuration; real tenant setting is NOT read or changed.
    original_auto_invoice=env.company.sale_automatic_invoice
    env.company.sale_automatic_invoice=True
    transaction.with_context(skip_sale_auto_invoice_send=True,tracking_disable=True,mail_notify_force_send=False)._post_process_with_lock()
    env.flush_all()
    invoices=transaction.invoice_ids
    assert transaction.is_post_processed and order.state=="sale"
    assert len(invoices)==1 and invoices.state=="posted" and invoices.move_type=="out_invoice"
    assert invoices.company_id.id==1 and invoices.partner_id==partner and invoices.currency_id.name=="USD"
    assert round(invoices.amount_total*100)==p["expected"]["totalMinor"]
    assert transaction.payment_id and transaction.payment_id.payment_transaction_id==transaction
    assert transaction.payment_id.invoice_ids==invoices
    first_ids=(invoices.ids,transaction.payment_id.id)
    transaction.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert (transaction.invoice_ids.ids,transaction.payment_id.id)==first_ids
    result=dict(nativeOrderConfirmed=True,nativeInvoicePosted=True,nativePaymentCreated=True,nativePostprocessingIdempotent=True,
        nativeInvoicePaymentState=invoices.payment_state,nativeInvoiceResidualMinor=round(invoices.amount_residual*100),
        nativePaymentState=transaction.payment_id.state,defaultSyntheticAutoInvoice=original_auto_invoice,syntheticAutoInvoiceEnabledForTest=True,
        productionConfigChanged=False,actualProviderRequests=False,outboundEmailSent=False,
        provenance="Actual pinned Odoo20 transaction-scoped order/invoice/payment post-processing in synthetic PostgreSQL16; Stripe and outbound confirmation mail mocked, network disabled")
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
print("TNGO_ACCOUNTING_NATIVE_RESULT="+json.dumps(result,sort_keys=True))
