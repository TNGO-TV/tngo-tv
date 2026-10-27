'use client';
import Link from 'next/link';
import {useEffect,useState,useCallback,useSyncExternalStore} from 'react';
import {useUser} from '@clerk/react';
import {useCustomerSessionEnabled} from '../account/account-panel';
import {hasCustomerSession} from '../../lib/client/customer-session';
import {Placecard,TextPlaceholder} from '../home-sections/placecard';

type Product={id:string;slug:string;title:string;price_minor:number;currency:string;stock:number;image:string|null};
type Line={product_id:string;title:string;price_minor:number;quantity:number;status?:string;stock?:number};
type Order={id:string;amount_minor:number;currency:string;status:string;refunded_minor:number;created_at:string};
type Data={scope?:string;products?:Product[];product?:Product;items?:Line[];orders?:Order[];order?:Order;next?:string|null};
type Props={mode:'catalogue'|'product'|'cart'|'orders'|'order';id?:string};
export const shopMoney=(minor:number,currency='USD')=>new Intl.NumberFormat('en-US',{style:'currency',currency}).format(minor/100);
class ShopRequestError extends Error {constructor(readonly status:number){super(status===409?'Changed. Retry.':status===429?'Retry shortly.':'Unavailable. Retry.');}}
async function api<T=Data>(path:string,init?:RequestInit):Promise<T>{const r=await fetch(`/api/shop/${path}`,{...init,cache:'no-store',headers:{...(init?.body?{'content-type':'application/json'}:{}),...init?.headers}});if(!r.ok){await r.arrayBuffer();throw new ShopRequestError(r.status);}return await r.json() as T;}
export function ShopApp(props:Props){const enabled=useCustomerSessionEnabled();return enabled?<SessionShop {...props}/>:<ShopView key={`${props.mode}:${props.id??''}`} {...props} account=""/>;}
function SessionShop(props:Props){const {user,isLoaded,isSignedIn}=useUser();return <ShopView key={`${props.mode}:${props.id??''}:${isLoaded&&isSignedIn?user.id:'signed-out'}`} {...props} account={isLoaded&&isSignedIn?user.id:''}/>;}
function ShopView({mode,id,account}:Props&{account:string}){
 const [data,setData]=useState<Data>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0),[checkoutKey,setCheckoutKey]=useState('');
 const privatePage=['cart','orders','order'].includes(mode),signedIn=Boolean(account);
 const storageKey=`tngo-shop-checkout:${account}`;
 const storedCheckoutKey=useSyncExternalStore(subscribeStorage,()=>readCheckoutKey(storageKey),()=>'');
 const activeCheckoutKey=checkoutKey||storedCheckoutKey;
 const path=mode==='catalogue'?'products':mode==='product'?`products/${encodeURIComponent(id??'')}`:mode==='order'?`orders/${encodeURIComponent(id??'')}`:mode;
 useEffect(()=>{if(privatePage&&(!signedIn||!hasCustomerSession()))return;const controller=new AbortController();
  const pending=signedIn&&mode==='orders'&&location.pathname==='/account/orders'?readCheckoutKey('tngo-shop-pending-product'):'';
  if(pending){api('cart',{signal:controller.signal}).then(previous=>api('cart',{method:'PUT',headers:{'x-tngo-account-scope':previous.scope??''},body:JSON.stringify({productId:pending,quantity:(previous.items?.find(line=>line.product_id===pending)?.quantity??0)+1}),signal:controller.signal})).then(()=>{if(!controller.signal.aborted){sessionStorage.removeItem('tngo-shop-pending-product');location.replace('/shop/cart');}}).catch(reason=>{if(!controller.signal.aborted){if(reason instanceof ShopRequestError&&[400,404,409].includes(reason.status))sessionStorage.removeItem('tngo-shop-pending-product');setError('Unavailable. Retry.');}});}
  else api(path,{signal:controller.signal}).then(d=>{if(!controller.signal.aborted){if(mode==='cart'&&(d.items?.length??0)>0){sessionStorage.removeItem(storageKey);setCheckoutKey('');}setData(d);}}).catch(reason=>{if(!controller.signal.aborted&&!(mode==='product'&&reason instanceof ShopRequestError&&reason.status===404))setError('Unavailable. Retry.');});
  return ()=>controller.abort();},[path,privatePage,signedIn,retry,mode,storageKey]);
 const mutate=useCallback(async(productId:string,quantity:number)=>{if(!signedIn||!hasCustomerSession()){try{sessionStorage.setItem('tngo-shop-pending-product',productId);location.assign('/sign-in?return_to=%2Faccount%2Forders');}catch{setError('Unavailable. Retry.');}return;}setBusy(true);setError('');try{const previous=mode==='product'?await api('cart'):null;const next=mode==='product'?(previous?.items?.find(line=>line.product_id===productId)?.quantity??0)+quantity:quantity;const cart=await api('cart',{method:'PUT',headers:{'x-tngo-account-scope':previous?.scope??data.scope??''},body:JSON.stringify({productId,quantity:next})});setCheckoutKey('');sessionStorage.removeItem(storageKey);if(mode==='cart')setData(cart);else location.assign('/shop/cart');}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[signedIn,mode,storageKey,data.scope]);
 async function checkout(){if(!signedIn||!hasCustomerSession())return;setBusy(true);setError('');try{const key=activeCheckoutKey||crypto.randomUUID();setCheckoutKey(key);sessionStorage.setItem(storageKey,key);const result=await api<{url:string}>('checkout',{method:'POST',headers:{'idempotency-key':key,'x-tngo-account-scope':data.scope??''}});const url=new URL(result.url);if(!['https://checkout.stripe.com','https://tngo.tv'].includes(url.origin)||url.username||url.password)throw new Error('Unavailable. Retry.');location.assign(url.href);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const title=mode==='catalogue'?'Shop':mode==='product'?data.product?.title:mode==='cart'?'Cart':mode==='order'?'Order':'Orders';
 const lines=mode==='cart'||mode==='order'?data.items??[]:[],orders=data.orders??[];
 const total=lines.reduce((amount,line)=>amount+line.price_minor*line.quantity,0);
 const cartUnavailable=mode==='cart'&&lines.some(line=>line.status!=='published'||(line.stock??0)<line.quantity);
 return <main className="shopContent" aria-busy={busy}>
  {title?<h1>{title}</h1>:<TextPlaceholder as="h1" text="Title"/>}
  <nav className="shopTabs" aria-label="Shop">{[['/shop','Shop'],['/shop/cart','Cart'],['/shop/orders','Orders']].map(([href,label])=><Link prefetch={false} href={href} data-tv-focus="" key={href}>{label}</Link>)}</nav>
  {error&&<div className="shopStatus" role="alert">{error} <button data-tv-focus="" onClick={()=>{setError('');setRetry(v=>v+1);}}>Retry</button></div>}
  {mode==='catalogue'&&<><div className="shopGrid">{Array.from({length:Math.max(4,Math.ceil((data.products?.length??0)/4)*4)},(_,index)=>data.products?.[index]??null).map((p,index)=><ProductTile key={p?.id??index} product={p}/>)}</div>{data.next&&<button className="shopButton" data-tv-focus="" onClick={async()=>{try{const result=await api(`products?after=${encodeURIComponent(data.next??'')}`);setData(old=>({...result,products:[...(old.products??[]),...(result.products??[])]}));}catch{setError('Unavailable. Retry.');}}}>More</button>}</>}
  {mode==='product'&&<><div className="shopDetail"><ProductTile product={data.product??null} detail/></div><button data-tv-focus="" className="shopButton" disabled={busy||!data.product||data.product.stock<1} onClick={()=>data.product&&void mutate(data.product.id,1)}>Add to cart</button></>}
  {['cart','orders','order'].includes(mode)&&<div className="shopRows">{mode==='orders'?(orders.length?orders:Array.from({length:3},()=>null)).map((o,i)=><div className="shopRow" key={o?.id??i}><div className="shopRowText">{o?<><h2>{o.id}</h2><p>{o.status.replaceAll('_',' ')}</p><p>{shopMoney(o.amount_minor,o.currency)}</p></>:<EmptyText/>}</div>{o?<Link prefetch={false} data-tv-focus="" className="shopButton shopOutline" href={`/shop/orders/${encodeURIComponent(o.id)}`}>View</Link>:<button className="shopButton shopOutline" disabled>View</button>}</div>):(lines.length?lines:Array.from({length:3},()=>null)).map((l,i)=><div className="shopRow" key={l?.product_id??i}><div className="shopRowText">{l?<><h2>{l.title}</h2><p>{mode==='cart'&&(l.status!=='published'||(l.stock??0)<l.quantity)?'Unavailable':l.quantity}</p><p>{shopMoney(l.price_minor*l.quantity)}</p></>:<EmptyText/>}</div>{mode==='cart'?<button data-tv-focus="" className="shopButton shopOutline" disabled={busy||!l} onClick={()=>l&&void mutate(l.product_id,0)}>Remove</button>:l?<Link prefetch={false} className="shopButton shopOutline" href="/shop" data-tv-focus="">View</Link>:<button className="shopButton shopOutline" disabled>View</button>}</div>)}</div>}
  {data.order&&<dl className="shopOrderSummary"><dt>Status</dt><dd>{data.order.status.replaceAll('_',' ')}</dd><dt>Total</dt><dd>{shopMoney(data.order.amount_minor)}</dd><dt>Refunded</dt><dd>{shopMoney(data.order.refunded_minor)}</dd></dl>}
  {mode==='cart'&&<><div className="shopTotal"><span>Total</span>{lines.length?<span>{shopMoney(total)}</span>:<TextPlaceholder as="span" text="Price"/>}</div><button className="shopButton" data-tv-focus="" disabled={busy||!signedIn||!data.scope||cartUnavailable||total>99999999||(!lines.length&&!activeCheckoutKey)} onClick={()=>void checkout()}>Checkout</button></>}
  {['orders','order'].includes(mode)&&<Link prefetch={false} href="/shop" className="shopButton" data-tv-focus="">Shop</Link>}
  {mode==='orders'&&data.next&&<button className="shopButton shopOutline" data-tv-focus="" onClick={async()=>{try{const result=await api(`orders?after=${encodeURIComponent(data.next??'')}`);setData(old=>({...result,orders:[...(old.orders??[]),...(result.orders??[])]}));}catch{setError('Unavailable. Retry.');}}}>More</button>}
 </main>;
}
function EmptyText(){return <><TextPlaceholder as="h2" text="Title"/><TextPlaceholder text="Label"/><TextPlaceholder text="Price"/></>;}
function ProductTile({product,detail=false}:{product:Product|null;detail?:boolean}){const content=<>{product?.image?<img className="shopPhoto" src={product.image} alt={product.title} width="1080" height="1350" loading="lazy"/>:<Placecard kind="portrait"/>}{product?<><h2>{product.title}</h2><p>{shopMoney(product.price_minor,product.currency)}</p></>:<><TextPlaceholder as="h2" text="Title"/><TextPlaceholder text="Price"/></>}</>;return product&&!detail?<Link prefetch={false} data-tv-focus="" className="shopTile" href={`/shop/${encodeURIComponent(product.slug)}`}>{content}</Link>:<article className="shopTile">{content}</article>;}

function subscribeStorage(update:()=>void){window.addEventListener('storage',update);return ()=>window.removeEventListener('storage',update);}
function readCheckoutKey(key:string){try{return sessionStorage.getItem(key)??'';}catch{return '';}}
