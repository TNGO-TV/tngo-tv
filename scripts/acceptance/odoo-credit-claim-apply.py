"""Native reviewed credit creation/post/reconciliation/PDF; synthetic environment only."""
from pathlib import Path
import base64
import datetime
exec(compile(Path("/candidate/scripts/acceptance/odoo-refund-claim-process.py").read_text(),"native-refund-fixture","exec"))
credit_claim=env.ref("tngo_merchandise_credit_online.claim_test_credit")
credit_apply=env.ref("tngo_merchandise_credit_online.apply_test_credit")
original_invoice=invoice
refund_child=child
payment=refund_child.payment_id
product_lines=invoice.invoice_line_ids.filtered(lambda l:l.display_type=="product")
assert len(product_lines)==1 and product_lines.price_unit==25
ce=dict(refundTransactionId=refund_child.id,refundId=refund_child.provider_reference,paymentId=payment.id,date=datetime.datetime.utcnow().date().isoformat(),lines=[[product_lines.id,0.4,2500]])
credit_request=dict(refund=request,expected=ce,requestSha256=sha(dict(sorted(dict(ce,refundRequestSha256=request["requestSha256"]).items()))))
def credit_run(scope,aid,payload=credit_request,review=None):
    ctx=dict(CTX,active_model="sale.order",active_id=order.id,active_ids=[order.id],tngo_credit=copy.deepcopy(payload))
    if review is not None:ctx["tngo_credit_review"]=copy.deepcopy(review)
    return scope["ir.actions.server"].browse(aid).with_context(**ctx).run()
def credits(scope=env):return scope["account.move"].search([("reversed_entry_id","=",original_invoice.id),("move_type","=","out_refund")])
provider_class._send_api_request=simulated_refund
order_class._send_order_confirmation_mail=lambda self:None
refund_calls.clear()
env.cr.commit();env.cr.rollback();env.invalidate_all()
initial_payments=env["account.payment"].search([("partner_id","=",partner.id)]).ids
try:
    # Claim receipt failure must roll back the native reversal, not leave an orphan credit.
    original_write=order_class.write
    def fail_credit_receipt(self,values):
        if self.id==order.id and "x_tngo_credit_claims" in values:raise RuntimeError("SYNTHETIC_CREDIT_RECEIPT_LOST")
        return original_write(self,values)
    order_class.write=fail_credit_receipt
    try:
        try:
            with env.cr.savepoint():credit_run(env,credit_claim.id)
            raise AssertionError("Expected failed claim receipt")
        except (RuntimeError,ValueError) as error:assert "SYNTHETIC_CREDIT_RECEIPT_LOST" in str(error),str(error)
    finally:order_class.write=original_write
    assert not credits() and not order.x_tngo_credit_claims
    try:
        with env.cr.savepoint():
            original_invoice._reverse_moves([{"ref":request["expected"]["operationKey"].replace(":refund:",":credit:")}],cancel=False)
            credit_run(env,credit_claim.id)
        raise AssertionError("Unclaimed existing credit was duplicated")
    except (UserError,ValueError) as error:assert "UNCLAIMED_DUPLICATE" in str(error),str(error)
    assert not credits()
    first=credit_run(env,credit_claim.id)
    review=dict(creditId=first["creditId"],snapshot=first["reviewedSnapshot"])
    assert first["requiresReview"] and len(credits())==1 and credits().state=="draft"
    assert credit_run(env,credit_claim.id)==first
    try:
        with env.cr.savepoint():credit_run(env,credit_apply.id,review=review)
        raise AssertionError("Uncommitted draft applied")
    except (UserError,ValueError) as error:assert "CLAIM_COMMIT_REQUIRED" in str(error),str(error)
    env.cr.rollback();env.invalidate_all()
    assert not credits()
    # Concurrent claims and replay of a lost committed acknowledgement produce one draft.
    held=threading.Event();release=threading.Event();out={}
    def claim_worker():
        try:
            with env.registry.cursor() as cr:
                scope=Environment(cr,1,CTX);out["claim"]=credit_run(scope,credit_claim.id);held.set();assert release.wait(10);cr.commit()
        except Exception as error:out["error"]=str(error);held.set()
    thread=threading.Thread(target=claim_worker);thread.start();assert held.wait(10);assert "error" not in out,out
    try:
        with env.registry.cursor() as cr:
            try:credit_run(Environment(cr,1,CTX),credit_claim.id);raise AssertionError("Concurrent claim unexpectedly passed")
            except Exception as error:assert type(error).__name__ in ("LockError","SerializationFailure") or "LockError" in str(error),str(error)
    finally:release.set();thread.join(10)
    assert not thread.is_alive() and "error" not in out,out
    env.cr.rollback();env.invalidate_all()
    first=credit_run(env,credit_claim.id);assert first==out["claim"] and len(credits())==1
    credit=credits();review=dict(creditId=credit.id,snapshot=first["reviewedSnapshot"])
    # Bind exact refund, original invoice, payment and reviewed accounting snapshot.
    for key,value in (("paymentId",second_child.payment_id.id),("refundTransactionId",second_child.id),("refundId",second_child.provider_reference)):
        changed=copy.deepcopy(credit_request);changed["expected"][key]=value;changed["requestSha256"]=sha(dict(sorted(dict(changed["expected"],refundRequestSha256=request["requestSha256"]).items())))
        try:
            with env.cr.savepoint():credit_run(env,credit_apply.id,changed,review)
            raise AssertionError("Substituted credit binding accepted")
        except (UserError,ValueError):pass
    for changed in (dict(creditId=original_invoice.id,snapshot=review["snapshot"]),dict(creditId=credit.id,snapshot=review["snapshot"][:-1])):
        try:
            with env.cr.savepoint():credit_run(env,credit_apply.id,review=changed)
            raise AssertionError("Changed explicit review accepted")
        except (UserError,ValueError) as error:assert "REVIEW_CHANGED" in str(error),str(error)
    try:
        with env.cr.savepoint():
            credit.invoice_line_ids.filtered(lambda l:l.display_type=="product").price_unit=26
            credit_run(env,credit_apply.id,review=review)
        raise AssertionError("Changed native draft accepted")
    except (UserError,ValueError) as error:assert "DRAFT_CHANGED" in str(error),str(error)
    try:
        with env.cr.savepoint():
            credit.action_post()
            credit_run(env,credit_apply.id,review=review)
        raise AssertionError("Unreviewed native posting state accepted")
    except (UserError,ValueError) as error:assert "DRAFT_CHANGED" in str(error),str(error)
    try:
        with env.cr.savepoint():
            product_lines.name="Changed original invoice description"
            credit_run(env,credit_apply.id,review=review)
        raise AssertionError("Changed original invoice accepted")
    except (UserError,ValueError) as error:assert "ORIGINAL_CHANGED" in str(error),str(error)
    # Failure after native posting and reconciliation rolls everything back together.
    order_class.write=fail_credit_receipt
    try:
        try:
            with env.cr.savepoint():credit_run(env,credit_apply.id,review=review)
            raise AssertionError("Expected failed application receipt")
        except (RuntimeError,ValueError) as error:assert "SYNTHETIC_CREDIT_RECEIPT_LOST" in str(error),str(error)
    finally:order_class.write=original_write
    assert credit.state=="draft" and not refund_child.invoice_ids and not payment.invoice_ids
    assert not payment.move_id.line_ids.filtered(lambda l:l.account_id.account_type=="asset_receivable").reconciled
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    # Concurrent reviewed applications serialize on the order before posting or reconciliation.
    held.clear();release.clear();out={}
    def apply_worker():
        try:
            with env.registry.cursor() as cr:
                scope=Environment(cr,1,CTX)
                try:out["applied"]=credit_run(scope,credit_apply.id,review=review)
                except Exception:
                    cm=scope["account.move"].browse(credit.id);cp=scope["account.payment"].browse(payment.id);ct=scope["payment.transaction"].browse(refund_child.id)
                    cl=cm.line_ids.filtered(lambda l:l.account_id.account_type=="asset_receivable");pl=cp.move_id.line_ids.filtered(lambda l:l.account_id.account_type=="asset_receivable")
                    out["diagnostic"]=dict(creditState=cm.state,creditPaymentState=cm.payment_state,residual=cm.amount_residual,childInvoices=ct.invoice_ids.ids,paymentInvoices=cp.invoice_ids.ids,paymentState=cp.state,creditLines=cl.ids,paymentLines=pl.ids,creditReconciled=cl.reconciled,paymentReconciled=pl.reconciled,creditFull=cl.full_reconcile_id.ids,paymentFull=pl.full_reconcile_id.ids,pairs=[(pair.debit_move_id.id,pair.credit_move_id.id,pair.amount) for pair in pl.matched_debit_ids|pl.matched_credit_ids])
                    raise
                held.set();assert release.wait(10);cr.commit()
        except Exception as error:out["error"]=str(error);held.set()
    thread=threading.Thread(target=apply_worker);thread.start();assert held.wait(10);assert "error" not in out,out
    try:
        with env.registry.cursor() as cr:
            try:credit_run(Environment(cr,1,CTX),credit_apply.id,review=review);raise AssertionError("Concurrent application unexpectedly passed")
            except Exception as error:assert type(error).__name__ in ("LockError","SerializationFailure") or "LockError" in str(error),str(error)
    finally:release.set();thread.join(10)
    assert not thread.is_alive() and "error" not in out,out
    env.cr.rollback();env.invalidate_all()
    applied=credit_run(env,credit_apply.id,review=review);assert applied==out["applied"] and applied["applied"]
    assert credit_run(env,credit_apply.id,review=review)==applied
    assert len(credits())==1 and credit.state=="posted" and credit.payment_state=="paid" and credit.amount_residual==0
    assert refund_child.invoice_ids==credit and payment.reconciled_invoice_ids==credit and payment.state=="reconciled"
    assert env["account.payment"].search([("partner_id","=",partner.id)]).ids==initial_payments
    assert all(c[0]=="GET" for c in refund_calls)
    # PDF generation is an explicit separate native operator step after accounting commits.
    env.cr.commit();env.cr.rollback();env.invalidate_all()
    send=env["account.move.send.wizard"].create(dict(move_id=credit.id,sending_methods=["manual"],invoice_edi_format=False,extra_edis=[]));send.action_send_and_print()
    attachment=credit.invoice_pdf_report_id
    assert attachment and attachment.type=="binary" and not attachment.public and attachment.res_model=="account.move" and attachment.res_id==credit.id and attachment.company_id.id==1 and attachment.mimetype=="application/pdf"
    pdf=credit.invoice_pdf_report_file.content;binary=credit.read(["invoice_pdf_report_file"])[0]["invoice_pdf_report_file"]
    assert binary["size"]==len(pdf) and base64.b64decode(binary["content"])==pdf and pdf.startswith(b"%PDF-")
    assert credit_run(env,credit_apply.id,review=review)==applied
    result=dict(nativeDraftReversal=True,explicitReviewedSnapshotRequired=True,claimReceiptRollbackNoOrphan=True,claimCommitRequired=True,concurrentClaimSingleCredit=True,concurrentApplySingleReconciliation=True,lostAcknowledgementReplayPassed=True,changedDraftAndBindingRejected=True,unclaimedDuplicateCreditRejected=True,unreviewedPostingStateRejected=True,completeAccountingSnapshotReviewed=True,originalInvoiceSnapshotImmutable=True,postReconcileReceiptRollback=True,exactOriginalInvoiceRefundPaymentCreditBinding=True,nativeCreditPostedPaidZeroResidual=True,noDuplicateCreditOrOutboundPayment=True,providerMutationRequests=0,nativeCreditPdfPrivate=True,nativeCreditPdfBytes=len(pdf),nativeCreditPdfSha256=hashlib.sha256(pdf).hexdigest(),actualProviderRequests=False,productionConfigChanged=False,browserAccepted=False)
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
print("TNGO_CREDIT_PRIMITIVE_RESULT="+json.dumps(result,sort_keys=True))
