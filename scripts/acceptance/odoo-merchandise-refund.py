"""Native partial refund/credit-note and lost-response probe; synthetic network-disabled DB only."""
from pathlib import Path
import base64
exec(compile(Path("/candidate/scripts/acceptance/odoo-checkout-accounting.py").read_text(),"native-accounting-fixture","exec"))
assert invoices.payment_state=="paid" and invoices.amount_residual==0
invoice=invoices
refund_ledger=[]
refund_calls=[]
lose_reply=[False]
def refund_provider(self,method,endpoint,**kwargs):
    assert self==provider
    assert (method,endpoint)==("POST","refunds")
    data=kwargs["data"]
    assert data==dict(payment_intent="pi_synthetic",amount=1000)
    assert not kwargs.get("idempotency_key"),"Pinned native behavior changed; reassess probe"
    refund_calls.append(copy.deepcopy(kwargs))
    response=dict(object="refund",id="re_synthetic_"+str(len(refund_ledger)+1),payment_intent="pi_synthetic",charge="ch_synthetic",amount=1000,currency="usd",status="succeeded",livemode=False)
    refund_ledger.append(response)
    if lose_reply[0]:
        lose_reply[0]=False
        raise RuntimeError("SYNTHETIC_REFUND_REPLY_LOST")
    return copy.deepcopy(response)
provider_class._send_api_request=refund_provider
order_class._send_order_confirmation_mail=lambda self:None
try:
    # Native operator credit-note workflow preserves reversal and sale-line relationships.
    reversal=env["account.move.reversal"].with_context(active_model="account.move",active_ids=invoice.ids).create(dict(move_ids=[Command.set(invoice.ids)],journal_id=invoice.journal_id.id,reason="Synthetic partial refund"))
    reversal.refund_moves()
    credit=reversal.new_move_ids
    assert len(credit)==1 and credit.state=="draft" and credit.move_type=="out_refund" and credit.reversed_entry_id==invoice
    lines=credit.invoice_line_ids.filtered(lambda row:row.display_type=="product")
    assert len(lines)==1
    lines.write(dict(quantity=1,price_unit=10))
    credit.action_post()
    assert minor(credit.amount_total)==1000 and credit in order.invoice_ids
    assert credit.company_id==invoice.company_id and credit.partner_id==partner
    # Invoke the actual native refund wizard once; it creates one negative child transaction.
    wizard=env["payment.refund.wizard"].create(dict(payment_id=transaction.payment_id.id,amount_to_refund=10))
    wizard.action_refund()
    refunds=env["payment.transaction"].search([("source_transaction_id","=",transaction.id),("operation","=","refund")])
    assert len(refunds)==1
    refund=refunds
    assert refund.amount==-10 and refund.state=="draft" and refund.partner_id==partner and refund.provider_id==provider
    assert not refund.invoice_ids,"Native refund unexpectedly links credit note; reassess workflow"
    event=env["payment.data"].search([("transaction_id","=",refund.id)])
    assert len(event)==1 and event.payload["refund"]["id"]=="re_synthetic_1"
    refund.with_context(payment_safe_write=True)._process(event.payload)
    assert refund.state=="done" and refund.provider_reference=="re_synthetic_1"
    refund.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    payment=refund.payment_id
    assert payment and payment.payment_type=="outbound" and payment.amount==10 and payment.payment_transaction_id==refund
    # This is a separate native operator reconciliation, not automatic credit-note creation.
    outstanding=payment.move_id.line_ids.filtered(lambda row:row.account_id.account_type=="asset_receivable" and not row.reconciled)
    assert len(outstanding)==1
    credit.js_assign_outstanding_line(outstanding.id)
    assert credit.payment_state=="paid" and credit.amount_residual==0 and payment.state=="reconciled"
    assert invoice.payment_state=="paid" and invoice.amount_residual==0
    snapshot=(refund.id,payment.id,credit.id,order.invoice_ids.ids)
    refund.with_context(payment_safe_write=True)._process(event.payload)
    refund.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert (refund.id,refund.payment_id.id,credit.id,order.invoice_ids.ids)==snapshot
    assert len(refund_calls)==1
    send=env["account.move.send.wizard"].create(dict(move_id=credit.id,sending_methods=["manual"],invoice_edi_format=False,extra_edis=[]))
    send.action_send_and_print()
    attachment=credit.invoice_pdf_report_id
    assert attachment and attachment.type=="binary" and not attachment.public
    assert attachment.res_model=="account.move" and attachment.res_id==credit.id and attachment.company_id.id==1 and attachment.mimetype=="application/pdf"
    pdf=credit.invoice_pdf_report_file.content
    binary=credit.read(["invoice_pdf_report_file"])[0]["invoice_pdf_report_file"]
    assert isinstance(binary,dict) and binary["size"]==len(pdf) and base64.b64decode(binary["content"])==pdf
    assert pdf.startswith(b"%PDF-") and len(pdf)>100
    # Lost API reply rolls back the new child but cannot roll back a provider-side refund.
    # This diagnostic is isolated in savepoints and intentionally proves retry is unsafe.
    lose_reply[0]=True
    try:
        with env.cr.savepoint():
            transaction.action_refund(amount_to_refund=10)
        raise AssertionError("Expected lost refund reply")
    except RuntimeError as error:
        assert str(error)=="SYNTHETIC_REFUND_REPLY_LOST"
    assert len(refund_ledger)==2
    assert env["payment.transaction"].search_count([("source_transaction_id","=",transaction.id),("operation","=","refund")])==1
    class ProbeRollback(Exception):pass
    try:
        with env.cr.savepoint():
            transaction.action_refund(amount_to_refund=10)
            assert len(refund_ledger)==3
            assert env["payment.transaction"].search_count([("source_transaction_id","=",transaction.id),("operation","=","refund")])==2
            raise ProbeRollback()
    except ProbeRollback:pass
    result=dict(nativePartialRefundDone=True,nativeRefundAmountMinor=-1000,nativeOutboundPaymentReconciled=True,nativeCreditNotePosted=True,nativeCreditNoteReversalAndOrderLinked=True,nativeCreditNotePaid=True,nativeCreditNoteResidualMinor=0,nativeCreditNotePdfPrivate=True,nativeCreditNotePdfBytes=len(pdf),nativeCreditNotePdfSha256=hashlib.sha256(pdf).hexdigest(),
        nativePostprocessingReplayNoDuplicate=True,creditNoteAndReconciliationAreSeparateOperatorSteps=True,refundInitiationReplaySafe=False,lostReplyRetryCreatesSecondSimulatedRefund=True,
        actualProviderRequests=False,productionConfigChanged=False,task12Accepted=False,browserAccepted=False,
        provenance="Pinned Odoo20 actual refund wizard/Stripe request mapping/payment.data/scoped processor/accounting/reversal/reconciliation; provider simulated, network disabled")
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
print("TNGO_REFUND_NATIVE_RESULT="+json.dumps(result,sort_keys=True))
