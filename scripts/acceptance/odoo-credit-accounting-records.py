"""Capture real post-apply read records; isolated synthetic setup, no PDF or provider network."""
from pathlib import Path
import datetime,re
# Reuse native refund acceptance only through the two completed refunds. The
# separate expired third-intent scenario remains preserved in its original test.
fixture=Path("/candidate/scripts/acceptance/odoo-refund-claim-process.py").read_text()
marker="    # A different claimed intent with no provider receipt must stop after the cutoff."
assert fixture.count(marker)==1
fixture=fixture.split(marker)[0]+"finally:\n    provider_class._send_api_request=original\n    order_class._send_order_confirmation_mail=original_confirmation\n"
exec(compile(fixture,"native-two-refund-fixture","exec"))
claim_credit=env.ref("tngo_merchandise_credit_online.claim_test_credit")
apply_credit=env.ref("tngo_merchandise_credit_online.apply_test_credit")
product=invoice.invoice_line_ids.filtered(lambda l:l.display_type=="product")
assert len(product)==1 and product.price_unit==25
provider_class._send_api_request=simulated_refund
order_class._send_order_confirmation_mail=lambda self:None
bundles=[]
try:
    for rr,rt,approved in ((request,child,completed),(second,second_child,recovered)):
        expected_credit=dict(refundTransactionId=rt.id,refundId=rt.provider_reference,paymentId=rt.payment_id.id,date=datetime.datetime.utcnow().date().isoformat(),lines=[[product.id,0.4,2500]])
        cr=dict(refund=copy.deepcopy(rr),expected=expected_credit,requestSha256=sha(dict(sorted(dict(expected_credit,refundRequestSha256=rr["requestSha256"]).items()))))
        context=dict(CTX,active_model="sale.order",active_id=order.id,active_ids=[order.id],tngo_credit=cr)
        quoted=claim_credit.with_context(**context).run()
        review=dict(creditId=quoted["creditId"],snapshot=quoted["reviewedSnapshot"])
        env.cr.commit();env.cr.rollback();env.invalidate_all()
        applied=apply_credit.with_context(**dict(context,tngo_credit_review=review)).run()
        assert applied["applied"] and applied["creditId"]==review["creditId"]
        env.cr.commit();env.cr.rollback();env.invalidate_all()
        bundles.append(dict(request=cr,result=applied,review=review,approvedRefund=dict(request=copy.deepcopy(rr),result=copy.deepcopy(approved))))
    source=Path("/candidate/lib/server/merchandise-credit-accounting-source.ts").read_text()
    fields=json.loads(re.search(r"export const CREDIT_ACCOUNTING_SOURCE_FIELDS=(\{.*?\}) as const;",source,re.S).group(1))
    transactions=transaction|env["payment.transaction"].search([("company_id","=",1),("source_transaction_id","=",transaction.id),("operation","=","refund")])
    payments=transactions.payment_id
    credit_moves=env["account.move"].search([("company_id","=",1),("reversed_entry_id","=",invoice.id),("move_type","=","out_refund")])
    assert len(transactions)==3 and len(credit_moves)==2
    moves=invoice|payments.move_id|credit_moves
    lines=moves.line_ids
    pairs=lines.matched_debit_ids|lines.matched_credit_ids
    selections={"sale.order":order,"payment.transaction":transactions,"account.payment":payments,"account.move":moves,"account.move.line":lines,"account.account":lines.account_id,"account.partial.reconcile":pairs,"account.full.reconcile":lines.full_reconcile_id,"sale.order.line":invoice.invoice_line_ids.sale_line_ids,"res.partner":partner|partner.commercial_partner_id,"res.currency":order.currency_id,"payment.provider":provider}
    records={}
    for model,rows in selections.items():
        names=fields[model]
        for name in names:assert ("x_tngo_merchandise_test_order" if name=="tngo_merchandise_test_order" else name) in rows._fields,(model,name)
        value=rows.sorted("id").read(["x_tngo_merchandise_test_order" if n=="tngo_merchandise_test_order" else n for n in names])
        if model=="sale.order":
            for row in value:row["tngo_merchandise_test_order"]=row.pop("x_tngo_merchandise_test_order")
        records[model]=value
    provider_records={"/v1/account":{"object":"account","id":"acct_synthetic"},"/v1/balance":{"object":"balance","livemode":False},"/v1/payment_intents/pi_synthetic":{k:v for k,v in intent.items() if k!="client_secret"},"/v1/charges/ch_synthetic":simulated_refund(provider,"GET","charges/ch_synthetic")}
    for data,item in refund_ledger.values():provider_records["/v1/refunds/"+item["id"]]=item
    provider_records["/v1/refunds?charge=ch_synthetic&limit=21"]={"object":"list","has_more":False,"data":[item for data,item in refund_ledger.values()]}
    captured=dict(input=dict(bundles[1],priorCredits=[bundles[0]]),records=records,provider=provider_records,actualProviderRequests=False,automaticPdfGenerated=False,provenance="Actual pinned Odoo20 read fields after two explicitly reviewed native credit applications; provider responses simulated, network disabled")
    assert all(m.state=="posted" and m.payment_state=="paid" and m.amount_residual==0 and not m.invoice_pdf_report_id for m in credit_moves)
    assert all(t.payment_id.state=="reconciled" and t.invoice_ids==t.payment_id.reconciled_invoice_ids for t in child|second_child)
    print("TNGO_CREDIT_ACCOUNTING_RECORDS="+json.dumps(captured,sort_keys=True,default=str))
    print("TNGO_CREDIT_ACCOUNTING_SCHEMA="+json.dumps(dict(actualReadFieldsValidated=True,exactAppliedCredits=len(credit_moves),nativePaidZeroResidual=True,nativeFullReconcileRows=len(lines.full_reconcile_id),outboundPartnerTypes=list(set((child|second_child).payment_id.mapped("partner_type"))),automaticPdfGenerated=False,actualProviderRequests=False),sort_keys=True))
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
