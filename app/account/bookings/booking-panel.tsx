"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useAuth} from "@clerk/react";
import {useCustomerSessionEnabled} from "../account-panel";
import type {CustomerBookings} from "../../../lib/server/instructor-bookings";
const labels:Record<string,string>={request:"Awaiting confirmation",booked:"Confirmed",attended:"Attended",no_show:"Not attended",cancelled:"Canceled"};
const paymentLabels:Record<string,string>={pending:"Awaiting payment confirmation",paid:"Paid",partially_refunded:"Partially refunded",refunded:"Refunded",disputed:"Disputed"};
const object=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==="object"&&!Array.isArray(v);
const integer=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const date=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
function validHistory(value:unknown):value is CustomerBookings{
 if(!object(value)||!Array.isArray(value.bookings)||value.bookings.length>50||typeof value.hasMore!=="boolean")return false;
 const ids=new Set<string>();
 return value.bookings.every(b=>{
  if(!object(b)||typeof b.id!=="string"||!/^instructor_[a-f0-9]{64}$/.test(b.id)||ids.has(b.id)
   ||typeof b.status!=="string"||!Object.hasOwn(labels,b.status)||!date(b.startsAt)||!date(b.endsAt)||!date(b.observedAt)
   ||!["confirmed","pending_native","not_requested"].includes(String(b.cancellation))||typeof b.canRequestCancellation!=="boolean"
   ||b.measuredBytes!==null&&!integer(b.measuredBytes)||!integer(b.measurementCount)||b.monthlyFeeMinor!==0||b.platformRateBasisPoints!==1800
   ||!object(b.dataPricing)||b.dataPricing.status!=="unpriced"||b.dataPricing.tariffId!==null||b.dataPricing.amountMinor!==null)return false;
  ids.add(b.id);
  if(b.payment===null)return ["unverified","not_required"].includes(String(b.paymentStatus))&&b.grossMinor===null&&b.allocation===null;
  const p=b.payment;
  return object(p)&&p.mode==="test"&&typeof p.paymentState==="string"&&Object.hasOwn(paymentLabels,p.paymentState)
   &&p.paymentState===b.paymentStatus&&typeof p.currency==="string"&&/^[A-Z]{3}$/.test(p.currency)&&date(p.observedAt)
   &&integer(p.grossMinor)&&Number(p.grossMinor)>0&&p.grossMinor===b.grossMinor&&integer(p.paidMinor)&&integer(p.refundedMinor)
   &&Number(p.refundedMinor)<=Number(p.paidMinor)&&Number(p.paidMinor)<=Number(p.grossMinor)&&typeof p.disputed==="boolean"
   &&object(p.allocation)&&integer(p.allocation.platformMinor)&&integer(p.allocation.participantMinor)
   &&p.allocation.currency===p.currency&&["held","pending","refunded","unreleased"].includes(String(p.allocation.settlement));
 });
}
export default function BookingPanel({instructor=false}:{instructor?:boolean}){
 const enabled=useCustomerSessionEnabled();
 return enabled?<ClerkBookings instructor={instructor}/>:<BookingWorkspace instructor={instructor}/>;
}
function ClerkBookings({instructor}:{instructor:boolean}){
 const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
 if(!isLoaded)return <p role="status">Checking your booking account…</p>;
 if(!isSignedIn||!userId||!sessionId)return <p>Sign in to view your bookings.</p>;
 return <BookingWorkspace key={JSON.stringify([userId,sessionId,instructor])} instructor={instructor}/>;
}
export function BookingWorkspace({instructor=false}:{instructor?:boolean}){
 const [data,setData]=useState<CustomerBookings|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null),mutation=useRef<AbortController|null>(null);
 const endpoint=instructor?"/api/academy-studio/bookings":"/api/account/bookings";
 const load=useCallback(async()=>{
  active.current?.abort();const controller=new AbortController();active.current=controller;setData(null);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(endpoint,{cache:"no-store",signal:controller.signal});if(!response.ok)throw Error();
   const next:unknown=await response.json();if(!validHistory(next))throw Error();if(active.current===controller&&!controller.signal.aborted)setData(next);
  }catch{if(active.current===controller)setError("Your bookings could not load. Refresh to try again.");}finally{clearTimeout(timer);}
 },[endpoint]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect
  void load();
  return()=>{active.current?.abort();active.current=null;mutation.current?.abort();mutation.current=null;};
 },[load]);
 async function cancel(id:string){
  if(mutation.current)return;const controller=new AbortController();mutation.current=controller;setBusy(true);setError("");setNotice("");
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"request_cancellation",bookingId:id}),signal:controller.signal});
   if(!response.ok)throw Error();const value=await response.json() as {status:string};
   if(!value||!["confirmed","pending_native"].includes(value.status))throw Error();
   if(mutation.current!==controller)return;
   setNotice(value.status==="confirmed"?"Cancellation is confirmed in the booking record.":"Cancellation request saved. The booking remains active until Odoo confirms cancellation.");
   await load();
  }catch{if(mutation.current===controller){setError("The cancellation request could not be confirmed. Refresh before trying again.");await load();}}
  finally{clearTimeout(timer);if(mutation.current===controller){mutation.current=null;setBusy(false);}}
 }
 const money=(minor:number,currency:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency}).format(minor/100);
 const displayDate=(date:string)=>new Date(date).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
 return <section className="creatorBilling" aria-label={instructor?"Instructor booking records":"Your booking records"}>
  <div className="creatorBillingHeading"><h2>{instructor?"Instructor bookings":"Your bookings"}</h2>
   <button disabled={busy} onClick={()=>{setError("");setNotice("");void load();}}>Refresh bookings</button></div>
  {error&&<p role="alert" className="billingNotice">{error}</p>}
  {notice&&<p role="status" className="billingNotice">{notice}</p>}
  {!data&&!error&&<p role="status">Loading bookings…</p>}
  {data&&<>
   <p className="billingNotice">New booking availability is not connected yet. These records reflect verified Odoo bookings; a cancellation request is not a confirmed cancellation.</p>
   {!data.bookings.length&&<p>No verified booking records are available for this account.</p>}
   {data.bookings.map(booking=><article className="creatorBillingRecord" key={booking.id}>
    <h3>{labels[booking.status]??"Status unavailable"}</h3>
    <p>{displayDate(booking.startsAt)} – {displayDate(booking.endsAt)}</p>
    <p>Times use your device’s time zone.</p>
    {booking.cancellation==="pending_native"&&<p className="billingNotice">Cancellation requested — awaiting native confirmation.</p>}
    {booking.cancellation==="confirmed"&&<p>Cancellation confirmed.</p>}
    <p>{booking.measuredBytes===null?"No provider data measurement is recorded yet.":`${booking.measuredBytes.toLocaleString()} measured bytes (${booking.measurementCount} source measurement${booking.measurementCount===1?"":"s"}).`}</p>
    <p>Data charge: unpriced. No tariff or monetary data charge is configured.</p>
    {instructor&&<p>Instructor monthly fee: $0. The platform share is 18% of verified gross booking revenue.</p>}
    {booking.payment&&<section aria-label="Booking payment">
     <h4>Payment — test record</h4>
     <p>Payment: {paymentLabels[booking.payment.paymentState]}.</p>
     <p>Booking total: {money(booking.payment.grossMinor,booking.payment.currency)}. Paid: {money(booking.payment.paidMinor,booking.payment.currency)}. Refunded: {money(booking.payment.refundedMinor,booking.payment.currency)}.</p>
     {booking.payment.disputed&&<p className="billingNotice">This payment is disputed. Settlement is on hold.</p>}
     {instructor&&booking.payment.paidMinor>0&&<p>Platform share: {money(booking.payment.allocation.platformMinor,booking.payment.currency)}. Instructor share: {money(booking.payment.allocation.participantMinor,booking.payment.currency)}. These amounts reflect recorded refunds; no payout has been released.</p>}
     {booking.status==="cancelled"&&booking.payment.refundedMinor<booking.payment.paidMinor&&<p>Booking cancellation does not confirm a payment refund.</p>}
     <p>Last payment check: {displayDate(booking.payment.observedAt)}.</p>
    </section>}
    {booking.paymentStatus==="unverified"&&<p>Native payment confirmation has not been linked to this record.</p>}
    {!instructor&&booking.canRequestCancellation&&<button disabled={busy} onClick={()=>void cancel(booking.id)}>Request cancellation</button>}
   </article>)}
   {data.hasMore&&<p>Showing your latest 50 booking records.</p>}
  </>}
 </section>;
}
