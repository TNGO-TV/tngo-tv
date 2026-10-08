"""Capture bounded actual native read records for offline read-only source-builder acceptance."""
from pathlib import Path
import re
exec(compile(Path("/candidate/scripts/acceptance/odoo-refund-claim-process.py").read_text(),"native-refund-fixture","exec"))
source=Path("/candidate/lib/server/merchandise-credit-native-source.ts").read_text()
fields=json.loads(re.search(r"export const CREDIT_NATIVE_SOURCE_FIELDS=(\{.*?\}) as const;",source,re.S).group(1))
payments=transaction.payment_id|child.payment_id
moves=invoice|payments.move_id
lines=moves.line_ids
pairs=lines.matched_debit_ids|lines.matched_credit_ids
selections={"sale.order":order,"payment.transaction":transaction|child,"account.payment":payments,"account.move":moves,
    "account.move.line":lines,"account.account":lines.account_id,"account.partial.reconcile":pairs,
    "sale.order.line":invoice.invoice_line_ids.sale_line_ids,"res.partner":partner|partner.commercial_partner_id,
    "res.currency":order.currency_id,"payment.provider":provider}
records={}
for model,rows in selections.items():
    names=fields[model]
    for name in names:assert ("x_tngo_merchandise_test_order" if name=="tngo_merchandise_test_order" else name) in rows._fields,(model,name)
    value=rows.sorted("id").read(["x_tngo_merchandise_test_order" if n=="tngo_merchandise_test_order" else n for n in names])
    if model=="sale.order":
        for row in value:row["tngo_merchandise_test_order"]=row.pop("x_tngo_merchandise_test_order")
    records[model]=value
public_intent={k:v for k,v in intent.items() if k!="client_secret"}
provider_records={"/v1/account":{"object":"account","id":"acct_synthetic"},"/v1/balance":{"object":"balance","livemode":False},
    "/v1/payment_intents/pi_synthetic":public_intent,"/v1/charges/ch_synthetic":simulated_refund(provider,"GET","charges/ch_synthetic")}
for data,item in refund_ledger.values():provider_records["/v1/refunds/"+item["id"]]=item
captured=dict(retained=dict(request=request,result=completed),records=records,provider=provider_records,provenance="Actual pinned Odoo20 read fields and receipt/accounting relationships from synthetic native refund acceptance; provider responses simulated, network disabled",actualProviderRequests=False)
print("TNGO_CREDIT_SOURCE_RECORDS="+json.dumps(captured,sort_keys=True,default=str))
print("TNGO_CREDIT_SOURCE_SCHEMA="+json.dumps(dict(outboundPartnerType=child.payment_id.partner_type,paymentTransactionIdField=True,reconciledInvoiceIdsField=True,moveIdField=True,commercialPartnerFields=True,unconsumedPaymentState=child.payment_id.state),sort_keys=True))
