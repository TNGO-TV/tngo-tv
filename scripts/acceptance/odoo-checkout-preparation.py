"""Actual Odoo20 ORM/action acceptance. Synthetic local database, no provider dispatch."""
import copy
import hashlib
import json
import threading
import time
import uuid
RUN_ID = uuid.uuid4().hex
from odoo import Command
from odoo.api import Environment
from odoo.exceptions import UserError

assert env.cr.dbname == "tngo_native_checkout_acceptance"
assert env.uid == 1
CTX = dict(allowed_company_ids=[1], website_id=1, mail_create_nosubscribe=True, mail_create_nolog=True, tracking_disable=True)
revision = lambda value: value.strftime("%Y-%m-%dT%H:%M:%S.000Z")
minor = lambda value: round(value * 100)
sha = lambda value: hashlib.sha256(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
def order_values(o):
    return [o.id,o.company_id.id,o.website_id.id,o.partner_id.id,o.partner_shipping_id.id,o.client_order_ref,o.state,o.currency_id.name,
        minor(o.amount_untaxed),minor(o.amount_tax),minor(o.amount_total),revision(o.write_date),
        [[l.id,o.id,l.product_id.id,int(l.product_uom_qty),minor(l.price_unit),minor(l.price_subtotal),minor(l.price_tax),minor(l.price_total),bool(l.is_delivery)] for l in o.order_line.sorted("id")]]
def address_values(a):
    return [a.id,a.company_id.id or None,a.parent_id.id or None,a.active,a.name,a.street,a.street2 or "",a.city,a.zip,a.country_id.id,a.state_id.id or None,revision(a.write_date)]

env.company.currency_id = env.ref("base.USD")
env["website"].browse(1).company_id = env.company
partner = env["res.partner"].create(dict(name="Synthetic checkout account",company_id=1))
address = env["res.partner"].create(dict(name="Synthetic checkout address",company_id=1,parent_id=partner.id,type="delivery",street="12 Offline Test Way",city="Test",zip="10001",country_id=env.ref("base.us").id))
pricelist = env["product.pricelist"].create(dict(name="Synthetic checkout USD",company_id=1,currency_id=env.ref("base.USD").id))
product = env["product.product"].create(dict(name="Synthetic service product",type="service",company_id=1,list_price=25,taxes_id=[Command.clear()]))
provider = env.ref("payment.payment_provider_stripe")
provider.write(dict(active=True,is_live=False,stripe_publishable_key="pk_test_synthetic_offline_only",stripe_secret_key="sk_test_synthetic_offline_only"))
method = provider.payment_method_ids.filtered(lambda m: m.code == "card")[:1]
assert method, "Native Stripe card method missing"
method.active = True
act = env.ref("tngo_merchandise_checkout_online.prepare_test_checkout")

def make_order(character):
    return env["sale.order"].with_context(**CTX).create(dict(company_id=1,website_id=1,partner_id=partner.id,partner_invoice_id=partner.id,partner_shipping_id=address.id,pricelist_id=pricelist.id,
        client_order_ref="tngo:merchandise:merch_"+sha(character+RUN_ID),x_tngo_merchandise_test_order=True,
        order_line=[Command.create(dict(product_id=product.id,product_uom_qty=2,price_unit=25,tax_ids=[Command.clear()]))]))
def payload(o):
    env.flush_all()
    os, ads = order_values(o), address_values(o.partner_shipping_id)
    e=dict(nativeOrderId=o.id,partnerId=partner.id,shippingPartnerId=address.id,providerId=provider.id,paymentMethodId=method.id,totalMinor=minor(o.amount_total),
        orderRevision=os[11],addressRevision=ads[11],orderFingerprint=sha(os),addressFingerprint=sha(ads),deliveryConfirmation={k:o.x_tngo_delivery_confirmation[k] for k in ("operationKey","requestSha256")} if o.x_tngo_delivery_confirmation else None,currency="USD",companyId=1,websiteId=1,
        operationKey=o.client_order_ref.replace("merchandise:","merchandise:checkout:"),mode="test")
    return dict(expected=e,requestSha256=sha(dict(sorted(e.items()))),orderSnapshot=os,addressSnapshot=ads)
def execute(scope, action_id, p):
    oid=p["expected"]["nativeOrderId"]
    return scope["ir.actions.server"].browse(action_id).with_context(**CTX,active_model="sale.order",active_id=oid,active_ids=[oid],tngo_checkout=copy.deepcopy(p)).run()

order=make_order("c")
p=payload(order)
first=execute(env,act.id,p)
env.flush_all()
assert first["prepared"] and first["transactionId"]
assert order.transaction_ids.ids == [first["transactionId"]]
assert execute(env,act.id,p)==first
assert order.transaction_ids.state == "draft"
assert not order.transaction_ids.provider_reference and not order.transaction_ids.is_live
assert order.x_tngo_checkout_preparation["request"] == p
result=dict(nativeCreate=True,exactLostReplyReplay=True,nativeReceipt=True,providerDispatch=False,transactionCount=1)
# Same-timestamp and accepted delivery/amount invariants use actual ORM rollback.
other=make_order("d")
q=payload(other)
try:
    with env.cr.savepoint():
        other.order_line.price_unit=26
        execute(env,act.id,q)
    raise AssertionError("Changed native price accepted")
except (UserError, ValueError) as error:
    assert "NATIVE_CHECKOUT_ORDER_CHANGED" in str(error), type(error).__name__
assert not other.transaction_ids
result["changedPriceRejected"]=True
# Native fixed-carrier delivery is accepted before preparation and blocked afterward.
physical=make_order("f")
physical.order_line.product_id=env["product.product"].create(dict(name="Synthetic physical book",type="consu",company_id=1,list_price=25,taxes_id=[Command.clear()]))
delivery_product=env["product.product"].create(dict(name="Synthetic fixed delivery",type="service",company_id=1,taxes_id=[Command.clear()]))
carrier=env["delivery.carrier"].create(dict(name="Synthetic fixed carrier",delivery_type="fixed",fixed_price=5,product_id=delivery_product.id,company_id=1,website_id=1,website_published=True))
wizard=env["choose.delivery.carrier"].create(dict(order_id=physical.id,carrier_id=carrier.id))
wizard.update_price();env.flush_all()
os,ads=order_values(physical),address_values(address)
de=dict(wizardId=wizard.id,nativeOrderId=physical.id,partnerId=partner.id,shippingPartnerId=address.id,carrierId=carrier.id,
    carrierRevision=revision(carrier.write_date),orderRevision=os[11],addressRevision=ads[11],wizardRevision=revision(wizard.write_date),
    orderFingerprint=sha(os),addressFingerprint=sha(ads),deliveryPriceMinor=500,currency="USD",companyId=1,websiteId=1,
    operationKey=physical.client_order_ref.replace("merchandise:","merchandise:shipping:")+":1",mode="test")
dp=dict(expected=de,requestSha256=sha(dict(sorted(de.items()))),orderSnapshot=os,addressSnapshot=ads)
da=env.ref("tngo_merchandise_delivery_online.confirm_test_delivery").with_context(**CTX,active_model="choose.delivery.carrier",active_id=wizard.id,active_ids=[wizard.id],tngo_delivery=dp)
assert da.run()["applied"]
pp=payload(physical)
assert execute(env,act.id,pp)["prepared"]
try:
    with env.cr.savepoint():
        da.run()
    raise AssertionError("Delivery altered after checkout")
except (UserError,ValueError) as error:
    assert "NATIVE_DELIVERY_PAYMENT_STARTED" in str(error),type(error).__name__
result["nativePhysicalDeliveryThenCheckout"]=True
result["nativeDeliveryBlockedAfterPreparation"]=True
# Separate PostgreSQL transactions contend on the same order and keep a single transaction.
concurrent=make_order("e")
p2=payload(concurrent)
oid,aid=concurrent.id,act.id
env.cr.commit()
registry=env.registry
held,release,started=threading.Event(),threading.Event(),threading.Event()
out={}
def first_worker():
    try:
        with registry.cursor() as cr:
            scope=Environment(cr,1,CTX)
            out["first"]=execute(scope,aid,p2)
            held.set()
            assert release.wait(15)
            cr.commit()
    except Exception as error:
        out["firstError"]=type(error).__name__+": "+str(error)
        held.set()
def second_worker():
    try:
        with registry.cursor() as cr:
            scope=Environment(cr,1,CTX)
            started.set()
            out["second"]=execute(scope,aid,p2)
            cr.commit()
    except Exception as error:
        out["secondError"]={"type":type(error).__name__,"sqlstate":getattr(error,"pgcode",None),"message":str(error)}
a=threading.Thread(target=first_worker);b=threading.Thread(target=second_worker)
a.start();assert held.wait(15) and "firstError" not in out,out
b.start();assert started.wait(15)
b.join(1)
release.set();a.join(15);b.join(15)
assert not a.is_alive() and not b.is_alive(),out
assert "firstError" not in out,out
if "secondError" in out:
    assert out["secondError"]["sqlstate"] in ("40001","55P03") or (out["secondError"]["type"]=="LockError" and out["secondError"]["message"]=="Cannot grab a lock on records"),out
else:
    assert out["second"]==out["first"],out
with registry.cursor() as cr:
    scope=Environment(cr,1,CTX)
    current=scope["sale.order"].browse(oid)
    assert len(current.transaction_ids)==1
    assert execute(scope,aid,p2)==out["first"]
    assert len(current.transaction_ids)==1
    result["concurrency"]={"oneNativeTransaction":True,"exactRetry":True,"second":out.get("secondError",out.get("second"))}
result["provenance"]="Pinned Odoo20 Community ORM and PostgreSQL16, network-disabled synthetic acceptance database; no external provider requests or tenant action"
print("TNGO_CHECKOUT_NATIVE_RESULT="+json.dumps(result,sort_keys=True))
