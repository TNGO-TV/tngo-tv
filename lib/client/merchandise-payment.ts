import {validateMerchandisePaymentSession,type MerchandisePaymentSession,type MerchandisePaymentScope} from "../domain/merchandise-payment-session";
export type PaymentElement={mount:(target:HTMLElement)=>void;destroy:()=>void;on:(event:string,callback:(event?:{complete?:boolean})=>void)=>void};
export type PaymentElements={create:(kind:"payment")=>PaymentElement};
export type PaymentStripe={elements:(options:{clientSecret:string})=>PaymentElements;confirmPayment:(options:{elements:PaymentElements;clientSecret:string;confirmParams:{return_url:string};redirect:"if_required"})=>Promise<{error?:unknown}>};
export type PaymentStripeFactory=(publishableKey:string)=>PaymentStripe|null;
const SCRIPT="https://js.stripe.com/v3/";
let loading:Promise<PaymentStripeFactory>|null=null;
const factories=new WeakMap<PaymentStripeFactory,Map<string,PaymentStripe>>();
export function loadMerchandiseStripe():Promise<PaymentStripeFactory>{
 if(typeof window==="undefined")return Promise.reject(new Error("PAYMENT_FORM_UNAVAILABLE"));
 if(loading)return loading;
 loading=new Promise<PaymentStripeFactory>((resolve,reject)=>{
  const page=window as typeof window&{Stripe?:PaymentStripeFactory};
  let script=document.querySelector<HTMLScriptElement>('script[data-tngo-payment-sdk="stripe-test"]');
  if(script&&script.src!==SCRIPT){reject(new Error("PAYMENT_FORM_UNAVAILABLE"));return;}
  const owned=!script;
  if(!script){script=document.createElement("script");script.src=SCRIPT;script.async=true;script.dataset.tngoPaymentSdk="stripe-test";}
  const element=script;
  const clear=()=>{clearTimeout(timer);element.removeEventListener("load",ready);element.removeEventListener("error",failed);};
  const failed=()=>{clear();if(owned)element.remove();reject(new Error("PAYMENT_FORM_UNAVAILABLE"));};
  const ready=()=>{if(typeof page.Stripe!=="function"){failed();return;}clear();resolve(page.Stripe);};
  const timer=setTimeout(failed,20000);
  element.addEventListener("load",ready);element.addEventListener("error",failed);
  if(!owned&&typeof page.Stripe==="function")ready();else if(owned)document.head.appendChild(element);
 }).catch(error=>{loading=null;throw error;});
 return loading;
}
/** Browser completion only requests protected server reconciliation; it cannot mark paid. */
export function createMerchandisePaymentForm(input:unknown,scope:MerchandisePaymentScope,factory:PaymentStripeFactory,onPending:()=>Promise<void>,onReady:(complete:boolean)=>void){
 let session:MerchandisePaymentSession|null=validateMerchandisePaymentSession(input,scope),active=true,busy=false;
 if(["processing","succeeded"].includes(session.status))throw new Error("PAYMENT_ALREADY_SUBMITTED");
 let instances=factories.get(factory);if(!instances){instances=new Map();factories.set(factory,instances);}
 let stripe=instances.get(session.publishableKey);
 if(!stripe){stripe=factory(session.publishableKey)??undefined;if(!stripe)throw new Error("PAYMENT_FORM_UNAVAILABLE");instances.set(session.publishableKey,stripe);}
 const elements=stripe.elements({clientSecret:session.clientSecret}),element=elements.create("payment");
 element.on("change",event=>{if(active)onReady(event?.complete===true);});
 element.on("loaderror",()=>{if(active)onReady(false);});
 return {
  mount(target:HTMLElement){if(!active)throw new Error("PAYMENT_FORM_UNAVAILABLE");element.mount(target);},
  async submit(){
   if(!active||!session||busy)throw new Error("PAYMENT_FORM_UNAVAILABLE");busy=true;
   try{
    const result=await stripe!.confirmPayment({elements,clientSecret:session.clientSecret,confirmParams:{return_url:session.appReturnUrl},redirect:"if_required"});
    if(!active)return;
    if(result.error)throw new Error("PAYMENT_DETAILS_REQUIRED");
    await onPending();
   }catch(error){if(!active)return;throw new Error(error instanceof Error&&error.message==="PAYMENT_DETAILS_REQUIRED"?"PAYMENT_DETAILS_REQUIRED":"PAYMENT_CONFIRMATION_UNAVAILABLE");}
   finally{busy=false;}
  },
  destroy(){if(!active)return;active=false;session=null;element.destroy();},
 };
}
