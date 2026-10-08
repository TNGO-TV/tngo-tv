"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {createMerchandisePaymentForm,loadMerchandiseStripe} from "../../lib/client/merchandise-payment";
import type {MerchandisePaymentSession,MerchandisePaymentScope} from "../../lib/domain/merchandise-payment-session";
export function MerchandisePayment({session,scope,onPending}:{session:MerchandisePaymentSession;scope:MerchandisePaymentScope;onPending:()=>Promise<void>}){
 const target=useRef<HTMLDivElement>(null),form=useRef<ReturnType<typeof createMerchandisePaymentForm>|null>(null),pending=useRef(onPending);
 const [complete,setComplete]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("Loading secure test payment…");
 useEffect(()=>{pending.current=onPending;},[onPending]);
 useEffect(()=>{
  let active=true;
  loadMerchandiseStripe().then(factory=>{
   if(!active||!target.current)return;
   setBusy(false);setComplete(false);setNotice("Loading secure test payment…");
   const instance=createMerchandisePaymentForm(session,scope,factory,()=>pending.current(),value=>{if(active){setComplete(value);setNotice("");}});
   form.current=instance;instance.mount(target.current);
  }).catch(()=>{if(active)setNotice("The secure payment form could not load. Reload the order and try again.");});
  return()=>{active=false;form.current?.destroy();form.current=null;};
 },[session,scope]);
 async function submit(event:FormEvent){
  event.preventDefault();if(!form.current||busy||!complete)return;setBusy(true);setNotice("");const current=form.current;
  try{await current.submit();if(form.current!==current)return;setNotice("Payment confirmation is pending. Refresh the order to check its verified status.");}
  catch(error){if(form.current!==current)return;setNotice(error instanceof Error&&error.message==="PAYMENT_DETAILS_REQUIRED"?"Check your payment details and try again.":"Payment confirmation is unavailable. Refresh the order before trying again.");}
  finally{if(form.current===current)setBusy(false);}
 }
 return <form className="merchSummary" onSubmit={submit} aria-label="Secure test payment"><h2>Test payment</h2><div ref={target}/>{notice&&<p role="status">{notice}</p>}<button type="submit" disabled={!complete||busy}>{busy?"Checking payment…":"Confirm test payment"}</button></form>;
}
