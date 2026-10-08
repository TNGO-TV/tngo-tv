"""Native API contract probe only; disposable synthetic database required."""
from pathlib import Path
exec(compile(Path("/tngo-tests/odoo-online-creator-fixture.py").read_text(),"creator-fixture","exec"))
cash=env["account.account"].create({"name":"Synthetic Creator settlement bank","code":"TGCP1000","account_type":"asset_cash","company_ids":[Command.set([1])]})
bank=env["account.journal"].create({"name":"Synthetic Creator settlement journal","code":"TGCP","type":"bank","company_id":1,"currency_id":usd.id,"default_account_id":cash.id})
inbound=bank.inbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
outbound=bank.outbound_payment_method_line_ids.filtered(lambda m:m.code=="manual")
assert len(inbound)==len(outbound)==1
inbound.payment_account_id=cash
outbound.payment_account_id=cash
data=request("SettlementProbe")
posted=invoke(data)
invoice=env["account.move"].browse(posted["nativeInvoiceId"])
assert invoice.state=="posted" and invoice.payment_state=="not_paid" and invoice.amount_residual==100
def register(target,amount,method):
    context=dict(env.context,active_model="account.move",active_id=target.id,active_ids=[target.id],skip_sale_auto_invoice_send=True)
    wizard=env["account.payment.register"].with_context(context).create({"journal_id":bank.id,"payment_method_line_id":method.id,
        "amount":amount,"currency_id":usd.id,"group_payment":False,"payment_difference_handling":"open","communication":"Synthetic confirmed provider accounting"})
    assert wizard.line_ids.move_id==target and len(wizard.line_ids)==1 and not wizard.require_partner_bank_account
    result=wizard.action_create_payments()
    assert result["res_model"]=="account.payment" and result["res_id"]>0
    payment=env["account.payment"].browse(result["res_id"])
    env.flush_all()
    assert payment.move_id.state=="posted" and payment.is_reconciled and payment.is_matched
    assert payment.reconciled_invoice_ids==target and payment.amount==amount and payment.partner_id==target.partner_id
    assert target.amount_residual==0 and target.payment_state=="paid"
    return payment
payment=register(invoice,100,inbound)
def credit(amount):
    wizard=env["account.move.reversal"].with_context(active_model="account.move",active_ids=[invoice.id]).create({
        "move_ids":[Command.set([invoice.id])],"journal_id":journal.id,"reason":"Synthetic confirmed provider refund"})
    action=wizard.refund_moves()
    assert action["res_model"]=="account.move" and action["res_id"]==wizard.new_move_ids.id
    result=wizard.new_move_ids
    assert result.state=="draft" and result.reversed_entry_id==invoice and result.move_type=="out_refund"
    assert len(result.invoice_line_ids)==1 and not result.x_tngo_creator_invoice_id and not result.x_tngo_creator_posting_receipt
    result.write({"website_id":1,"ref":data["reference"],"invoice_line_ids":[Command.update(result.invoice_line_ids.id,{"price_unit":amount})]})
    result.action_post()
    assert result.amount_total==amount and result.amount_residual==amount
    refund=register(result,amount,outbound)
    return {"creditId":result.id,"paymentId":refund.id,"minor":round(amount*100),"paymentState":result.payment_state}
first=credit(1.23)
second=credit(98.77)
assert invoice.payment_state=="paid" and invoice.amount_residual==0
assert sum(item["minor"] for item in [first,second])==10000
print("TNGO_CREATOR_SETTLEMENT_CONTRACT="+json.dumps({"checks":["actual_public_payment_wizard","exact_single_invoice_reconciliation",
 "manual_accounting_only_no_provider_dispatch","linked_native_partial_credit","remaining_full_refund_credit","credit_payment_reconciled",
 "original_posting_marker_not_copied_to_credit","integer_refund_conservation"],"paymentId":payment.id,"invoiceId":invoice.id,
 "credits":[first,second],"nativeInvoiceState":invoice.payment_state,"nativeResidualMinor":round(invoice.amount_residual*100),
 "liveRecords":False,"source":"Pinned disposable native Odoo20 public wizard methods; no guarded settlement action implementation claimed"}))
env.cr.rollback()
