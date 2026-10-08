"""Native physical order, private invoice document and stock fulfilment; synthetic/offline."""
from pathlib import Path
import ast
import base64
setup=Path("/candidate/scripts/acceptance/odoo-checkout-preparation.py").read_text().split('order=make_order("c")')[0]
exec(compile(setup,"checkout-fixture-setup","exec"))
provider.stripe_publishable_key="pk_test_synthetic"
product.write(dict(type="consu",is_storable=True))
warehouse=env["stock.warehouse"].search([("company_id","=",1)],limit=1)
assert warehouse
location=warehouse.lot_stock_id
env["stock.quant"]._update_available_quantity(product,location,10)
order=make_order("f")
delivery_product=env["product.product"].create(dict(name="Synthetic journey delivery",type="service",company_id=1,taxes_id=[Command.clear()]))
carrier=env["delivery.carrier"].create(dict(name="Synthetic journey fixed carrier",delivery_type="fixed",fixed_price=5,product_id=delivery_product.id,company_id=1,website_id=1,website_published=True))
wizard=env["choose.delivery.carrier"].create(dict(order_id=order.id,carrier_id=carrier.id));wizard.update_price();env.flush_all()
os,ads=order_values(order),address_values(address)
de=dict(wizardId=wizard.id,nativeOrderId=order.id,partnerId=partner.id,shippingPartnerId=address.id,carrierId=carrier.id,
    carrierRevision=revision(carrier.write_date),orderRevision=os[11],addressRevision=ads[11],wizardRevision=revision(wizard.write_date),
    orderFingerprint=sha(os),addressFingerprint=sha(ads),deliveryPriceMinor=500,currency="USD",companyId=1,websiteId=1,
    operationKey=order.client_order_ref.replace("merchandise:","merchandise:shipping:")+":1",mode="test")
dp=dict(expected=de,requestSha256=sha(dict(sorted(de.items()))),orderSnapshot=os,addressSnapshot=ads)
assert env.ref("tngo_merchandise_delivery_online.confirm_test_delivery").with_context(**CTX,active_model="choose.delivery.carrier",active_id=wizard.id,active_ids=[wizard.id],tngo_delivery=dp).run()["applied"]
p=payload(order);assert p["expected"]["totalMinor"]==5500
prepared=execute(env,act.id,p);transaction=order.transaction_ids
env.cr.commit()
request=dict(transactionId=transaction.id,stripeAccountId="acct_synthetic",stripeCustomerId="cus_synthetic",stripePublishableKey="pk_test_synthetic",preparationSha256=p["requestSha256"])
ctx=dict(CTX,active_model="sale.order",active_id=order.id,active_ids=[order.id],tngo_checkout=p,tngo_processing=request)
assert env.ref("tngo_merchandise_processing_online.claim_test_checkout").with_context(**ctx).run()["claimed"]
env.cr.commit()
provider_class=type(env["payment.provider"]);original=provider_class._send_api_request
ledger={};calls=[];fail_once=[False]
# Reuse the explicitly simulated provider implementation, never a real API transport.
fixture_source=Path("/candidate/scripts/acceptance/odoo-checkout-processing.py").read_text()
function=next(n for n in ast.parse(fixture_source).body if isinstance(n,ast.FunctionDef) and n.name=="simulated")
exec(compile(ast.Module(body=[function],type_ignores=[]),"simulated-stripe-fixture","exec"))
provider_class._send_api_request=simulated
order_class=type(env["sale.order"]);original_confirmation=order_class._send_order_confirmation_mail
order_class._send_order_confirmation_mail=lambda self:None
try:
    env.ref("tngo_merchandise_processing_online.process_test_checkout").with_context(**ctx).run()
    intent=next(iter(ledger.values()))[1]
    intent.update(status="succeeded",amount_received=5500,latest_charge="ch_synthetic",payment_method={"id":"pm_synthetic","type":"card","card":{"brand":"visa"}})
    observation=dict(paymentIntentId="pi_synthetic",status="succeeded",amountReceived=5500,latestCharge="ch_synthetic",paymentMethodId="pm_synthetic")
    env.ref("tngo_merchandise_completion_online.record_test_checkout").with_context(**dict(ctx,tngo_recording=observation)).run()
    event=env["payment.data"].search([("transaction_id","=",transaction.id)]);assert len(event)==1
    transaction.with_context(payment_safe_write=True)._process(event.payload)
    env.company.sale_automatic_invoice=True
    transaction.with_context(skip_sale_auto_invoice_send=True,tracking_disable=True,mail_notify_force_send=False)._post_process_with_lock()
    invoice=transaction.invoice_ids
    assert len(invoice)==1 and invoice.state=="posted" and invoice.payment_state=="paid" and minor(invoice.amount_total)==5500
    assert invoice.amount_residual==0 and order.state=="sale"
    outgoing=order.picking_ids.filtered(lambda picking:picking.picking_type_code=="outgoing")
    assert len(outgoing)==1 and outgoing.sale_id==order and outgoing.partner_id==address and outgoing.company_id.id==1
    outgoing.action_assign()
    assert outgoing.state=="assigned"
    moves=outgoing.move_ids.filtered(lambda move:move.product_id==product)
    assert len(moves)==1 and moves.product_uom_qty==2
    moves.quantity=2
    moves.picked=True
    outcome=outgoing.button_validate()
    assert outgoing.state=="done",outcome
    assert product.with_context(location=location.id).qty_available==8
    send=env["account.move.send.wizard"].create(dict(move_id=invoice.id,sending_methods=["manual"],invoice_edi_format=False,extra_edis=[]))
    send.action_send_and_print()
    attachment=invoice.invoice_pdf_report_id
    assert attachment and attachment.type=="binary" and not attachment.public
    assert attachment.res_model=="account.move" and attachment.res_id==invoice.id and attachment.company_id.id==1 and attachment.mimetype=="application/pdf"
    pdf=invoice.invoice_pdf_report_file.content
    binary=invoice.read(["invoice_pdf_report_file"])[0]["invoice_pdf_report_file"]
    assert isinstance(binary,dict) and binary["size"]==len(pdf) and base64.b64decode(binary["content"])==pdf
    assert pdf.startswith(b"%PDF-") and len(pdf)>100
    snapshot=(transaction.invoice_ids.ids,transaction.payment_id.id,order.picking_ids.ids)
    transaction.with_context(skip_sale_auto_invoice_send=True)._post_process_with_lock()
    assert (transaction.invoice_ids.ids,transaction.payment_id.id,order.picking_ids.ids)==snapshot
    result=dict(nativePhysicalOrderConfirmed=True,nativeInvoicePaid=True,nativeInvoicePdfPrivate=True,nativePdfBytes=len(pdf),nativePdfSha256=hashlib.sha256(pdf).hexdigest(),
        nativePickingDone=True,nativeStockBefore=10,nativeStockAfter=8,quantityDelivered=2,postprocessingIdempotent=True,
        actualProviderRequests=False,productionConfigChanged=False,browserAccepted=False,syntheticAutoInvoiceEnabled=True,
        provenance="Actual pinned Odoo20 delivery/checkout/payment/accounting/PDF/stock ORM; synthetic product/stock/provider ledger and confirmation mail stub; network disabled")
finally:
    provider_class._send_api_request=original
    order_class._send_order_confirmation_mail=original_confirmation
print("TNGO_PHYSICAL_JOURNEY_RESULT="+json.dumps(result,sort_keys=True))
