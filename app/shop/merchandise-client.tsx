"use client";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../account/account-panel";
import { customerSignInPath } from "../../lib/auth/customer";
import { MAX_MERCHANDISE_INVOICE_BYTES, merchandiseStorefrontPath, type CartLine } from "../../lib/domain/merchandise";
import type { createMerchandiseCommerce } from "../../lib/server/merchandise-commerce";
import type { publicMerchandiseStorefront } from "../../lib/server/merchandise-catalog";
import {MerchandisePayment} from "./merchandise-payment";
import {validateMerchandisePaymentSession,type MerchandisePaymentSession} from "../../lib/domain/merchandise-payment-session";
import type {createMerchandisePayments} from "../../lib/server/merchandise-payments";
type PaymentResponse=Awaited<ReturnType<ReturnType<typeof createMerchandisePayments>["execute"]>>;
type Cart=Awaited<ReturnType<ReturnType<typeof createMerchandiseCommerce>["cart"]>>;
type Order=Awaited<ReturnType<ReturnType<typeof createMerchandiseCommerce>["getOrder"]>>;
type Store=ReturnType<typeof publicMerchandiseStorefront>;
function MerchandiseSession({children}:{children:ReactNode}){
 const enabled=useCustomerSessionEnabled();
 return enabled?<ClerkMerchandiseSession>{children}</ClerkMerchandiseSession>:children;
}
function ClerkMerchandiseSession({children}:{children:ReactNode}){
 const {isLoaded,userId,sessionId}=useAuth();
 if(!isLoaded)return <p role="status">Checking your shopping account...</p>;
 return <Fragment key={JSON.stringify([userId??null,sessionId??null])}>{children}</Fragment>;
}
export function MerchandiseStore({store}:{store:Store}){return <MerchandiseSession><MerchandiseStoreWorkspace store={store}/></MerchandiseSession>;}
export function MerchandiseCart(){return <MerchandiseSession><MerchandiseCartWorkspace/></MerchandiseSession>;}
export function MerchandiseOrder({orderId}:{orderId:string}){return <MerchandiseSession><MerchandiseOrderWorkspace key={orderId} orderId={orderId}/></MerchandiseSession>;}
export function MerchandiseOrders(){return <MerchandiseSession><MerchandiseOrdersWorkspace/></MerchandiseSession>;}
const money=(value:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value/100);
const checkoutLede="Checkout is being connected. You can review available products and save a cart. No payment is collected.";
class RequestError extends Error{constructor(readonly code:string){super(code);}}
async function request<T>(url:string,method="GET",body?:unknown,signal?:AbortSignal):Promise<T>{
 const response=await fetch(url,{method,cache:"no-store",signal,headers:{accept:"application/json",...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json() as T & {code?:string};
 if(!response.ok)throw new RequestError(data.code??"UNAVAILABLE");return data;
}
function message(error:unknown){
 const code=error instanceof RequestError?error.code:"UNAVAILABLE";
 return code==="ACCOUNT_REQUIRED"?"Sign in to save your cart.":code==="ACCOUNT_CHANGED"?"Your account changed. Reload and review this account's cart before continuing."
 :code==="CART_CHANGED"||code==="ORDER_CHANGED"?"This changed in another tab. Reload to review the latest version."
 :code==="CART_PRODUCT_UNAVAILABLE"||code==="CART_PRODUCT_CHANGED"?"A product changed or is no longer available. Review your cart."
 :code==="NATIVE_CHECKOUT_NOT_CONFIGURED"?"Checkout is not connected yet. No order or payment was submitted."
 :code==="NATIVE_QUOTE_CHANGED"?"The order details changed. Return to your cart and review a new test order.":code==="NATIVE_OUTCOME_UNKNOWN"?"Order confirmation is pending. Refresh this order before trying again."
 :code==="NATIVE_DOCUMENTS_NOT_CONFIGURED"?"Invoice downloads are not connected yet."
 :code==="NATIVE_DELIVERY_CONFIRM_NOT_CONFIGURED"?"Delivery selection is not connected yet. No delivery method was applied."
 :code.startsWith("DELIVERY_")||code.startsWith("NATIVE_DELIVERY_")||code==="NATIVE_CARRIER_CHANGED"?"Delivery details changed or could not be confirmed. Review the latest order and delivery method."
 :code==="INVOICE_DOCUMENT_NOT_FOUND"||code.startsWith("NATIVE_INVOICE_")?"This invoice PDF is unavailable or changed. Refresh the order and try again."
 :code.startsWith("PAYMENT_")?"Payment confirmation is pending or changed. Reload the order before trying again.":code.startsWith("MERCHANDISE_")?"Payment evidence could not be verified. Order status has not been updated.":code==="NATIVE_EVIDENCE_INCOMPLETE"?"The native order history is incomplete. Payment and refund status could not be refreshed."
 :"This could not be completed. Reload and try again.";
}
function useCart(){
 const alive=useRef(true);
 const [cart,setCart]=useState<Cart|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{alive.current=true;const controller=new AbortController();request<Cart>("/api/account/merchandise/cart","GET",undefined,controller.signal).then(setCart).catch(error=>{if(!controller.signal.aborted)setNotice(message(error));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>{alive.current=false;controller.abort();};},[]);
 async function reload(){setBusy(true);setNotice("");try{setCart(await request<Cart>("/api/account/merchandise/cart"));}catch(error){setCart(null);setNotice(message(error));}finally{setBusy(false);}}
 async function save(lines:CartLine[]){
  if(!cart||busy)return;setBusy(true);setNotice("");
  try{setCart(await request<Cart>("/api/account/merchandise/cart","PUT",{accountScope:cart.accountScope,expectedVersion:cart.version,lines}));setNotice("Cart saved.");}
  catch(error){setNotice(message(error));if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code))setCart(null);}
  finally{setBusy(false);}
 }
 return {cart,setCart,notice,setNotice,busy,setBusy,loading,reload,save,alive};
}
function MerchandiseStoreWorkspace({store}:{store:Store}){
 const state=useCart();
 async function add(storefrontKey:string){
  if(!state.cart)return;
  const old=state.cart.lines.find(line=>line.storefront===store.storefront&&line.storefrontKey===storefrontKey);
  const lines=old?state.cart.lines.map(line=>line===old?{...line,quantity:Math.min(20,line.quantity+1)}:line):[...state.cart.lines,{storefront:store.storefront,storefrontKey,quantity:1}];
  await state.save(lines);
 }
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>{store.title}</h1><nav aria-label="Shop"><Link href="/shop">Shop</Link><Link href="/shop/cart">Your cart</Link></nav>
 <p className="merchNotice">{state.cart?.checkout==="test_configured"?"Test checkout: tax and delivery are confirmed on the order before payment.":"Checkout is being connected. Tax and delivery will be confirmed before payment."}</p>
 {state.notice&&<p role="status">{state.notice}</p>}
 {!state.loading&&!state.cart&&<p><Link href={customerSignInPath(merchandiseStorefrontPath(store.storefront))}>Sign in</Link> to save your cart. <button onClick={state.reload} disabled={state.busy}>Reload cart</button></p>}
 {store.status!=="ready"?<p>The catalog is temporarily unavailable. Please check back soon.</p>:!store.products.length?<p>No products are published here yet.</p>:<ul className="merchGrid">{store.products.map(product=><li key={product.storefrontKey}><p>{product.kind.replaceAll("_"," ")}</p><h2>{product.title}</h2><p><strong>{money(product.unitPriceMinor)}</strong> USD</p><button disabled={!state.cart||state.busy} onClick={()=>add(product.storefrontKey)}>Add to cart</button></li>)}</ul>}
 </main>;
}
function MerchandiseCartWorkspace(){
 const state=useCart();
 async function prepare(){
  if(!state.cart||state.busy)return;state.setBusy(true);state.setNotice("");
  try{const order=await request<Order>("/api/account/merchandise/orders","POST",{accountScope:state.cart.accountScope,expectedCartVersion:state.cart.version,idempotencyKey:"cart-"+state.cart.version+"-"+state.cart.accountScope.slice(0,24)});if(state.alive.current)window.location.assign("/shop/orders/"+encodeURIComponent(order.orderId));}
  catch(error){state.setNotice(message(error));if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code))state.setCart(null);}
  finally{state.setBusy(false);}
 }
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Your cart</h1><p className="shopLede">{state.cart?.checkout==="test_configured"?"Tax and delivery are confirmed on the order before a test payment.":checkoutLede}</p>
 {state.notice&&<p role="status">{state.notice}</p>}
 <section className="shopSection"><h2>Saved in this cart</h2>
 {state.loading?<p>Loading your cart…</p>:!state.cart?<p><Link href={customerSignInPath("/shop/cart")}>Sign in</Link> to view your cart.</p>:<>
 {!state.cart.lines.length?<p>Your cart is empty.</p>:<ul className="shopRows">{state.cart.lines.map(line=>{
  const item=state.cart?.items.find(value=>value.storefront===line.storefront&&value.storefrontKey===line.storefrontKey);
  return <li className="shopRow shopLine" key={line.storefront+line.storefrontKey}><span className="shopDot" aria-hidden="true"/><div><p className="shopLineTitle">{item?.title??"Product unavailable"}</p><Link href={merchandiseStorefrontPath(line.storefront)}>View storefront</Link><p className="shopLineMeta">{item?money(item.unitPriceMinor)+" each":"Price needs confirmation"}</p><div className="merchCartActions"><label>Quantity <input aria-label={"Quantity for "+(item?.title??line.storefrontKey)} type="number" min={1} max={20} value={line.quantity} disabled={state.busy} onChange={event=>{const quantity=Number(event.target.value);if(Number.isInteger(quantity)&&quantity>=1&&quantity<=20)void state.save(state.cart!.lines.map(value=>value===line?{...value,quantity}:value));}}/></label><button disabled={state.busy} onClick={()=>state.save(state.cart!.lines.filter(value=>value!==line))}>Remove</button></div></div></li>;
 })}</ul>}
 <section className="merchSummary" aria-label="Cart total"><dl><dt>Product subtotal</dt><dd>{state.cart.subtotalMinor===null?"Unavailable":money(state.cart.subtotalMinor)}</dd><dt>Tax</dt><dd>Confirmed with order</dd><dt>Delivery</dt><dd>Confirmed with order</dd></dl>
 {state.cart.checkout==="not_configured"&&<p>Checkout is not connected yet. Your cart is saved; no order or payment has been submitted.</p>}
 <button disabled={state.busy||!state.cart.lines.length||state.cart.pricingStatus!=="current"||state.cart.checkout!=="test_configured"} onClick={prepare}>Review test order</button></section>
 </>}
 </section>
 <p><button disabled={state.busy||state.loading} onClick={state.reload}>Reload cart</button></p>
 <nav className="shopRows" aria-label="Shop"><Link className="shopRow" href="/shop"><span className="shopDot" aria-hidden="true"/>Continue shopping</Link><Link className="shopRow" href="/shop/orders"><span className="shopDot" aria-hidden="true"/>Your orders</Link><Link className="shopRow" href="/account"><span className="shopDot" aria-hidden="true"/>Your account</Link></nav></main>;
}
const orderLabels:Record<string,string>={preparing:"Preparing order",outcome_unknown:"Order confirmation pending",quoted:"Review your order",checkout_pending:"Checkout confirmation pending",payment_pending:"Payment confirmation pending",paid:"Payment verified",disputed:"Payment disputed",partially_refunded:"Partially refunded",refunded:"Refunded",awaiting_delivery:"Choose delivery",rate_pending:"Delivery price pending",rate_ready:"Review delivery price",confirmation_pending:"Delivery confirmation pending"};
function MerchandiseOrderWorkspace({orderId}:{orderId:string}){
 const [order,setOrder]=useState<Order|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [payment,setPayment]=useState<MerchandisePaymentSession|null>(null),[operation,setOperation]=useState<PaymentResponse["operation"]>(null);
 const paymentScope=useMemo(()=>payment?{orderId:payment.orderId,accountScope:payment.accountScope,orderVersion:payment.orderVersion,origin:window.location.origin}:null,[payment]);
 const [carriers,setCarriers]=useState<Array<{key:string;name:string}>>([]),[carrierKey,setCarrierKey]=useState(""),[rateSelectionKey,setRateSelectionKey]=useState(""),[deliveryReviewed,setDeliveryReviewed]=useState(false);
 const path="/api/account/merchandise/orders/"+encodeURIComponent(orderId),alive=useRef(true),downloadAbort=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;const returned=new URL(window.location.href);if(returned.searchParams.has("payment_intent_client_secret")||returned.searchParams.has("payment_intent")||returned.searchParams.has("redirect_status"))window.history.replaceState(window.history.state,"","/shop/orders/"+encodeURIComponent(orderId));const controller=new AbortController();request<Order>(path,"GET",undefined,controller.signal).then(setOrder).catch(error=>{if(!controller.signal.aborted)setNotice(message(error));});return()=>{alive.current=false;controller.abort();downloadAbort.current?.abort();downloadAbort.current=null;};},[path,orderId]);
 async function reloadOrder(){
  if(busy)return;setBusy(true);setNotice("");setPayment(null);setOperation(null);setOrder(null);setCarriers([]);setCarrierKey("");setRateSelectionKey("");setDeliveryReviewed(false);
  try{const latest=await request<Order>(path);if(alive.current)setOrder(latest);}
  catch(error){if(alive.current)setNotice(message(error));}
  finally{if(alive.current)setBusy(false);}
 }
 async function paymentAction(action:"begin"|"refresh"){
  if(!order||busy)return;setBusy(true);setNotice("");setPayment(null);
  try{
   const current=operation??order.paymentOperation;
   const base={accountScope:order.accountScope,expectedVersion:order.version};
   if(action==="refresh"&&!current)throw new RequestError("PAYMENT_PROCESSING_REQUIRED");
   let result=await request<PaymentResponse>(path+"/payment","POST",{action,...base,...(action==="refresh"?{operationId:current!.operationId,expectedOperationVersion:current!.version}:{})});
   if(!alive.current)return;
   if(action==="begin")for(let step=0;step<3&&!result.payment&&result.operation;step++){
    // The server rejects an active lease and safely resumes an expired one.
    // This loop starts only after the customer explicitly retries checkout.
    result=await request<PaymentResponse>(path+"/payment","POST",{action:"advance",...base,operationId:result.operation.operationId,expectedOperationVersion:result.operation.version});
    if(!alive.current)return;
   }
   setOrder(result.order);setOperation(result.operation);
   if(result.payment){
    const accepted=validateMerchandisePaymentSession(result.payment,{orderId,accountScope:order.accountScope,orderVersion:order.version,origin:window.location.origin});
    setPayment(accepted);
   }
   if(action==="refresh"&&!result.order.paymentVerified)setNotice("Payment confirmation is pending. Check the order status again shortly.");
  }catch(error){if(alive.current){setNotice(message(error));if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code)){setOrder(null);setOperation(null);}}}
  finally{if(alive.current)setBusy(false);}
 }
 async function download(documentKey:string){
  if(!order||busy)return;setBusy(true);setNotice("");
  const controller=new AbortController();downloadAbort.current=controller;
  try{
   const response=await fetch(path+"/invoice",{method:"POST",cache:"no-store",signal:controller.signal,headers:{"content-type":"application/json",accept:"application/pdf"},body:JSON.stringify({accountScope:order.accountScope,expectedVersion:order.version,documentKey})});
   if(!response.ok){const error=await response.json() as {code?:string};throw new RequestError(error.code??"UNAVAILABLE");}
   const length=Number(response.headers.get("content-length"));
   if(response.headers.get("content-type")!=="application/pdf"||!Number.isSafeInteger(length)||length<1||length>MAX_MERCHANDISE_INVOICE_BYTES)throw new RequestError("NATIVE_INVOICE_DOCUMENT_INVALID");
   const blob=await response.blob();
   if(blob.size!==length)throw new RequestError("NATIVE_INVOICE_DOCUMENT_INVALID");
   if(!alive.current||controller.signal.aborted)return;
   const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="tngo-test-"+documentKey+".pdf";link.rel="noreferrer";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setNotice("Invoice PDF download started.");
  }catch(error){
   if(alive.current&&!controller.signal.aborted){setNotice(message(error));if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code))setOrder(null);}
  }finally{if(alive.current&&!controller.signal.aborted)setBusy(false);if(downloadAbort.current===controller)downloadAbort.current=null;}
 }
 async function update(action:"checkout"|"refresh"|"delivery_options"|"delivery_rate"|"delivery_confirm"){
  if(!order||busy)return;setBusy(true);setNotice("");setPayment(null);setDeliveryReviewed(false);
  try{
   const body={action,accountScope:order.accountScope,expectedVersion:order.version,...(action.startsWith("delivery_")?{expectedShippingVersion:order.delivery?.version}:{}),...(action==="delivery_rate"?{carrierKey}:{} )};
   if(action==="delivery_options"){
    const result=await request<{order:Order;choices:Array<{key:string;name:string}>}>(path,"POST",body);if(!alive.current)return;
    setOrder(result.order);setCarriers(result.choices);setCarrierKey("");
   }else{const result=await request<Order>(path,"POST",body);if(!alive.current)return;setOrder(result);if(action==="delivery_rate")setRateSelectionKey(carrierKey);}
   setDeliveryReviewed(false);
  }catch(error){
   if(!alive.current)return;setNotice(message(error));
   if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code))setOrder(null);
   else{try{const current=await request<Order>(path);if(alive.current)setOrder(current);}catch{if(alive.current)setOrder(null);}}
  }finally{if(alive.current)setBusy(false);}
 }
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Your merchandise order</h1><p className="shopLede">{order&&(order.paymentVerified||order.paymentConfigured)?"Tax, delivery, and the order total shown here are the confirmed amounts for this test order.":checkoutLede}</p>
 {notice&&<p role="alert">{notice}</p>}
 {!order&&notice&&<p><button disabled={busy} onClick={reloadOrder}>Reload order</button></p>}
 {order&&<><section className="shopSection"><h2>This order</h2><h2 className="shopStatus">{orderLabels[order.status]??"Order status"}</h2><ul className="shopRows">{order.items.map((item,index)=><li className="shopRow shopLine" key={index}><span className="shopDot" aria-hidden="true"/><div><p className="shopLineTitle">{item.title}</p><p className="shopLineMeta">{item.quantity} × {money(item.unitPriceMinor)} <strong>{money(item.unitPriceMinor*item.quantity)}</strong></p></div></li>)}</ul></section>
 {order.totals&&<section className="merchSummary"><dl><dt>Products</dt><dd>{money(order.totals.subtotalMinor)}</dd><dt>Tax</dt><dd>{money(order.totals.taxMinor)}</dd><dt>Delivery</dt><dd>{money(order.totals.shippingMinor)}</dd><dt>Total USD</dt><dd>{money(order.totals.totalMinor)}</dd></dl></section>}
 {order.delivery&&order.delivery.state!=="applied"&&<section className="merchSummary" aria-label="Delivery selection">
 <h2>Delivery address</h2><address>{order.delivery.address.name}<br/>{order.delivery.address.street}{order.delivery.address.street2&&<><br/>{order.delivery.address.street2}</>}<br/>{order.delivery.address.city} {order.delivery.address.postalCode}<br/>{order.delivery.address.country}</address>
 {order.delivery.state==="confirmation_pending"?<p>Delivery confirmation is pending. <button disabled={busy} onClick={()=>update("delivery_confirm")}>Check delivery confirmation</button></p>:<>
 <p><button disabled={busy||!order.deliveryConfigured} onClick={()=>update("delivery_options")}>Load delivery methods</button></p>
 {carriers.length>0&&<fieldset><legend>Delivery method</legend>{carriers.map(carrier=><label className="merchCarrier" key={carrier.key}><input type="radio" name="delivery-method" value={carrier.key} checked={carrierKey===carrier.key} disabled={busy} onChange={()=>{setCarrierKey(carrier.key);setDeliveryReviewed(false);}}/>{carrier.name}</label>)}<button disabled={busy||!carrierKey} onClick={()=>update("delivery_rate")}>Get delivery price</button></fieldset>}
 {order.delivery.state==="rate_pending"&&<p>The delivery price is pending. Reload delivery methods to check again.</p>}
 {order.delivery.rate&&(!carrierKey||carrierKey===rateSelectionKey)&&<><p><strong>{order.delivery.rate.carrier}: {money(order.delivery.rate.amountMinor)} USD</strong></p><p>Tax and the full order total will be confirmed in the next review.</p>
 <label className="merchCarrier"><input type="checkbox" checked={deliveryReviewed} disabled={busy} onChange={event=>setDeliveryReviewed(event.target.checked)}/>I reviewed this delivery method and price.</label>
 {!order.delivery.confirmationConfigured&&<p>Delivery selection is not connected yet. No delivery method has been applied.</p>}
 <p><button disabled={busy||!deliveryReviewed||!order.delivery.confirmationConfigured} onClick={()=>update("delivery_confirm")}>Apply delivery method</button></p></>}
 </>}
 </section>}
 {!order.deliveryConfigured&&<p>Checkout is not connected. Payment and delivery have not been confirmed.</p>}
 {order.status==="quoted"&&!order.paymentOperation&&!operation&&order.delivery?.state==="applied"&&<p><button disabled={busy||!order.deliveryConfigured} onClick={()=>update("delivery_options")}>Change delivery method</button></p>}
 {order.status==="quoted"&&<p><button disabled={busy||!order.deliveryConfigured} onClick={()=>order.paymentConfigured?paymentAction("begin"):update("checkout")}>Continue to test checkout</button></p>}
 {payment&&paymentScope&&(["processing","succeeded"].includes(payment.status)?<p role="status">Payment confirmation is pending. Check the verified order status below.</p>:<MerchandisePayment key={payment.paymentIntentId+":"+payment.orderVersion} session={payment} scope={paymentScope} onPending={async()=>{await paymentAction("refresh");}}/>)}
 {order.checkoutUrl&&<p><a href={order.checkoutUrl} rel="noreferrer">Open test checkout</a></p>}
 {(!order.delivery||order.delivery.state==="applied")&&<p><button disabled={busy||!order.deliveryConfigured} onClick={()=>order.paymentConfigured&&(operation||order.paymentOperation)?paymentAction("refresh"):update("refresh")}>Refresh order status</button></p>}
 {order.refundPending&&<p role="status">Refund processing is under review. Any amounts shown are the last confirmed amounts.</p>}
 {order.settlementStatus==="held"&&<p role="status">This payment is disputed. Settlement is on hold.</p>}
 {order.paymentVerified&&<><p>Payment and invoice verified. {order.invoices.count} invoice(s).</p><section aria-label="Invoice documents"><h2>Invoices and credit notes</h2><p>PDFs are supplied by the invoice issuer when available.</p><ul className="merchDocuments">{order.documents.map(document=><li key={document.key}><button disabled={busy||!order.deliveryConfigured} onClick={()=>download(document.key)}>Download {document.label} PDF</button></li>)}</ul></section>{order.refund&&order.refund.amountMinor>0&&<p>Verified refund: {money(order.refund.amountMinor)}</p>}<h2>Delivery</h2>{order.fulfilment.length?<ul>{order.fulfilment.map((item,index)=><li key={index}>{item.state}</li>)}</ul>:<p>Delivery has not been confirmed yet.</p>}</>}
 </>}
 <nav className="shopRows" aria-label="Shop"><Link className="shopRow" href="/shop/cart"><span className="shopDot" aria-hidden="true"/>Your cart</Link></nav>
 </main>;
}

function MerchandiseOrdersWorkspace(){
 const [orders,setOrders]=useState<Order[]|null>(null),[notice,setNotice]=useState("");
 useEffect(()=>{const controller=new AbortController();request<{orders:Order[]}>("/api/account/merchandise/orders","GET",undefined,controller.signal).then(result=>setOrders(result.orders)).catch(error=>{if(!controller.signal.aborted)setNotice(message(error));});return()=>controller.abort();},[]);
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Your merchandise orders</h1><p className="shopLede">{checkoutLede}</p>
 {notice&&<p role="alert">{notice}</p>}
 <section className="shopSection"><h2>This account</h2>{orders===null&&!notice?<p>Loading your orders...</p>:orders?.length?<ul className="shopRows">{orders.map(order=><li className="shopRow shopLine" key={order.orderId}><span className="shopDot" aria-hidden="true"/><div><p className="shopLineTitle">{order.items.map(item=>item.title).filter(Boolean).join(", ")||(orderLabels[order.status]??"Order status")}</p><p className="shopLineMeta">{orderLabels[order.status]??"Order status"} · Test order</p><Link href={"/shop/orders/"+order.orderId}>View order</Link></div></li>)}</ul>:!notice&&<p>You have no merchandise orders yet.</p>}</section>
 <nav className="shopRows" aria-label="Shop"><Link className="shopRow" href="/shop"><span className="shopDot" aria-hidden="true"/>Continue shopping</Link><Link className="shopRow" href="/shop/cart"><span className="shopDot" aria-hidden="true"/>Your cart</Link></nav>
 {notice&&<Link href={customerSignInPath("/account")}>Your account</Link>}
 </main>;
}
