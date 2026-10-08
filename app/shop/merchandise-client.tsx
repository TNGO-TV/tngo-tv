"use client";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../account/account-panel";
import { customerSignInPath } from "../../lib/auth/customer";
import { MAX_MERCHANDISE_INVOICE_BYTES, merchandiseStorefrontPath, type CartLine } from "../../lib/domain/merchandise";
import type { createMerchandiseCommerce } from "../../lib/server/merchandise-commerce";
import type { publicMerchandiseStorefront } from "../../lib/server/merchandise-catalog";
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
 :code==="NATIVE_OUTCOME_UNKNOWN"?"Order confirmation is pending. Refresh this order before trying again."
 :code==="NATIVE_DOCUMENTS_NOT_CONFIGURED"?"Invoice downloads are not connected yet."
 :code==="INVOICE_DOCUMENT_NOT_FOUND"||code.startsWith("NATIVE_INVOICE_")?"This invoice PDF is unavailable or changed. Refresh the order and try again."
 :code==="NATIVE_EVIDENCE_INCOMPLETE"?"The native order history is incomplete. Payment and refund status could not be refreshed."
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
 <p className="merchNotice">Checkout is being connected. Tax and delivery will be confirmed before payment.</p>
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
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Your cart</h1><nav aria-label="Shop"><Link href="/shop">Continue shopping</Link><Link href="/shop/orders">Your orders</Link><Link href="/account">Your account</Link></nav>
 {state.notice&&<p role="status">{state.notice}</p>}{state.loading?<p>Loading your cart…</p>:!state.cart?<p><Link href={customerSignInPath("/shop/cart")}>Sign in</Link> to view your cart.</p>:<>
 {!state.cart.lines.length?<p>Your cart is empty.</p>:<ul className="merchCartLines">{state.cart.lines.map(line=>{
  const item=state.cart?.items.find(value=>value.storefront===line.storefront&&value.storefrontKey===line.storefrontKey);
  return <li key={line.storefront+line.storefrontKey}><div><h2>{item?.title??"Product unavailable"}</h2><Link href={merchandiseStorefrontPath(line.storefront)}>View storefront</Link><p>{item?money(item.unitPriceMinor)+" each":"Price needs confirmation"}</p></div><div className="merchCartActions"><label>Quantity <input aria-label={"Quantity for "+(item?.title??line.storefrontKey)} type="number" min={1} max={20} value={line.quantity} disabled={state.busy} onChange={event=>{const quantity=Number(event.target.value);if(Number.isInteger(quantity)&&quantity>=1&&quantity<=20)void state.save(state.cart!.lines.map(value=>value===line?{...value,quantity}:value));}}/></label><button disabled={state.busy} onClick={()=>state.save(state.cart!.lines.filter(value=>value!==line))}>Remove</button></div></li>;
 })}</ul>}
 <section className="merchSummary" aria-label="Cart total"><dl><dt>Product subtotal</dt><dd>{state.cart.subtotalMinor===null?"Unavailable":money(state.cart.subtotalMinor)}</dd><dt>Tax</dt><dd>Confirmed with order</dd><dt>Delivery</dt><dd>Confirmed with order</dd></dl>
 {state.cart.checkout==="not_configured"&&<p>Checkout is not connected yet. Your cart is saved; no order or payment has been submitted.</p>}
 <button disabled={state.busy||!state.cart.lines.length||state.cart.pricingStatus!=="current"||state.cart.checkout!=="test_configured"} onClick={prepare}>Review test order</button></section>
 </>}
 <p><button disabled={state.busy||state.loading} onClick={state.reload}>Reload cart</button></p></main>;
}
const orderLabels:Record<string,string>={preparing:"Preparing order",outcome_unknown:"Order confirmation pending",quoted:"Review your order",checkout_pending:"Checkout confirmation pending",payment_pending:"Payment confirmation pending",paid:"Payment verified",partially_refunded:"Partially refunded",refunded:"Refunded"};
function MerchandiseOrderWorkspace({orderId}:{orderId:string}){
 const [order,setOrder]=useState<Order|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const path="/api/account/merchandise/orders/"+encodeURIComponent(orderId),alive=useRef(true),downloadAbort=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;const controller=new AbortController();request<Order>(path,"GET",undefined,controller.signal).then(setOrder).catch(error=>{if(!controller.signal.aborted)setNotice(message(error));});return()=>{alive.current=false;controller.abort();downloadAbort.current?.abort();downloadAbort.current=null;};},[path]);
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
 async function update(action:"checkout"|"refresh"){
  if(!order||busy)return;setBusy(true);setNotice("");
  try{setOrder(await request<Order>(path,"POST",{action,accountScope:order.accountScope,expectedVersion:order.version}));}
  catch(error){setNotice(message(error));if(error instanceof RequestError&&["ACCOUNT_REQUIRED","ACCOUNT_CHANGED"].includes(error.code))setOrder(null);}
  finally{setBusy(false);}
 }
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP · TEST ORDER</p><h1>{order?orderLabels[order.status]??"Order status":"Your order"}</h1><Link href="/shop/cart">Your cart</Link>
 {notice&&<p role="alert">{notice}</p>}
 {order&&<><ul className="merchCartLines">{order.items.map((item,index)=><li key={index}>{item.title} × {item.quantity}<strong>{money(item.unitPriceMinor*item.quantity)}</strong></li>)}</ul>
 {order.totals&&<section className="merchSummary"><dl><dt>Products</dt><dd>{money(order.totals.subtotalMinor)}</dd><dt>Tax</dt><dd>{money(order.totals.taxMinor)}</dd><dt>Delivery</dt><dd>{money(order.totals.shippingMinor)}</dd><dt>Total USD</dt><dd>{money(order.totals.totalMinor)}</dd></dl></section>}
 {!order.deliveryConfigured&&<p>Checkout is not connected. Payment and delivery have not been confirmed.</p>}
 {order.status==="quoted"&&<p><button disabled={busy||!order.deliveryConfigured} onClick={()=>update("checkout")}>Continue to test checkout</button></p>}
 {order.checkoutUrl&&<p><a href={order.checkoutUrl} rel="noreferrer">Open test checkout</a></p>}
 <p><button disabled={busy||!order.deliveryConfigured} onClick={()=>update("refresh")}>Refresh order status</button></p>
 {order.paymentVerified&&<><p>Payment and invoice verified. {order.invoices.count} invoice(s).</p><section aria-label="Invoice documents"><h2>Invoices and credit notes</h2><p>PDFs are supplied by the invoice issuer when available.</p><ul className="merchDocuments">{order.documents.map(document=><li key={document.key}><button disabled={busy||!order.deliveryConfigured} onClick={()=>download(document.key)}>Download {document.label} PDF</button></li>)}</ul></section>{order.refund&&order.refund.amountMinor>0&&<p>Verified refund: {money(order.refund.amountMinor)}</p>}<h2>Delivery</h2>{order.fulfilment.length?<ul>{order.fulfilment.map((item,index)=><li key={index}>{item.state}</li>)}</ul>:<p>Delivery has not been confirmed yet.</p>}</>}
 </>}
 </main>;
}

function MerchandiseOrdersWorkspace(){
 const [orders,setOrders]=useState<Order[]|null>(null),[notice,setNotice]=useState("");
 useEffect(()=>{const controller=new AbortController();request<{orders:Order[]}>("/api/account/merchandise/orders","GET",undefined,controller.signal).then(result=>setOrders(result.orders)).catch(error=>{if(!controller.signal.aborted)setNotice(message(error));});return()=>controller.abort();},[]);
 return <main className="merchShop"><p className="merchEyebrow">TNGO SHOP</p><h1>Your merchandise orders</h1><nav aria-label="Shop"><Link href="/shop">Continue shopping</Link><Link href="/shop/cart">Your cart</Link></nav>
 {notice&&<p role="alert">{notice}</p>}{orders===null&&!notice?<p>Loading your orders...</p>:orders?.length?<ul className="merchCartLines">{orders.map(order=><li key={order.orderId}><div><h2>{order.items.map(item=>item.title).join(", ")}</h2><p>{orderLabels[order.status]??"Order status"} · Test order</p></div><Link href={"/shop/orders/"+order.orderId}>View order</Link></li>)}</ul>:!notice&&<p>You have no merchandise orders yet.</p>}
 {notice&&<Link href={customerSignInPath("/account")}>Your account</Link>}
 </main>;
}
