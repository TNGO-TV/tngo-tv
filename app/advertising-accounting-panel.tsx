"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "./account/account-panel";
import type { AdvertisingAccountingDashboard } from "../lib/server/advertising-accounting";
import "./advertising-accounting.css";
type Data=Partial<Pick<AdvertisingAccountingDashboard,"reviewed"|"sponsors"|"canReconcile"|"requests">>&Pick<AdvertisingAccountingDashboard,"records"|"hasMore"|"mode"|"accountingAuthority">;
function valid(value:unknown):value is Data{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const v=value as Data;
 if(v.requests!==undefined){
  if(!v.requests||typeof v.requests!=="object"||!Array.isArray(v.requests.records)||v.requests.records.length>50
   ||typeof v.requests.hasMore!=="boolean"||new Set(v.requests.records.map(r=>r?.requestId)).size!==v.requests.records.length
   ||!v.requests.records.every(r=>r&&typeof r.requestId==="string"&&/^ad_request_[a-f0-9]{64}$/.test(r.requestId)
    &&typeof r.headline==="string"&&r.headline.length<=255&&Number.isSafeInteger(r.messageVersion)&&r.messageVersion>0
    &&["link","reconcile"].includes(r.action)&&["pending","completed"].includes(r.status)
    &&typeof r.requestedAt==="string"&&Number.isFinite(Date.parse(r.requestedAt))
    &&(r.status==="pending"?r.observationId===null:typeof r.observationId==="string"&&/^ad_observation_[a-f0-9]{64}$/.test(r.observationId))))return false;
 }
 return v.mode==="test"&&v.accountingAuthority==="odoo"&&Array.isArray(v.records)&&v.records.every(r=>typeof r.contractId==="string"&&typeof r.headline==="string"
  &&/^[A-Z]{3}$/.test(r.currency)&&Number.isSafeInteger(r.grossMinor)&&Number.isSafeInteger(r.paidMinor)&&Number.isSafeInteger(r.refundedMinor));
}
const money=(amount:number|null,currency:string)=>amount===null?"Pending":new Intl.NumberFormat("en-US",{style:"currency",currency}).format(amount/100);
const labels:Record<string,string>={pending:"Payment pending",paid:"Paid",partially_refunded:"Partly refunded",refunded:"Refunded",disputed:"Disputed",unobserved:"Awaiting reconciliation"};
export function AdvertisingAccountingPanel({owner=false}:{owner?:boolean}){
 const enabled=useCustomerSessionEnabled();
 return enabled?<SignedIn owner={owner}/>:<Workspace owner={owner}/>;
}
function SignedIn({owner}:{owner:boolean}){
 const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
 if(!isLoaded)return <p role="status">Checking your account…</p>;
 if(!isSignedIn||!userId||!sessionId)return <p role="status">Sign in to view your advertising.</p>;
 return <Workspace key={JSON.stringify([userId,sessionId])} owner={owner}/>;
}
function Workspace({owner}:{owner:boolean}){
 const [data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[working,setWorking]=useState(false);
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[review,setReview]=useState(""),[sponsor,setSponsor]=useState(""),[order,setOrder]=useState(""),[reference,setReference]=useState("");
 const reading=useRef<AbortController|null>(null),writing=useRef<AbortController|null>(null);
 const endpoint=owner?"/api/studio/advertising-accounting":"/api/account/advertising";
 const load=useCallback(async()=>{
  reading.current?.abort();const controller=new AbortController();reading.current=controller;
  const timer=setTimeout(()=>controller.abort(),15000);setLoading(true);setData(null);
  try{
   const response=await fetch(endpoint,{cache:"no-store",signal:controller.signal});
   if(!response.ok)throw new Error();
   const result=await response.json();if(!valid(result))throw new Error();
   if(reading.current===controller&&!controller.signal.aborted)setData(result);
  }catch{if(reading.current===controller)setError("Advertising records could not be loaded. Refresh to try again.");}
  finally{clearTimeout(timer);if(reading.current===controller)setLoading(false);}
 },[endpoint]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect
  void load();
  return()=>{reading.current?.abort();reading.current=null;writing.current?.abort();writing.current=null;};
 },[load]);
 async function send(action:string,contractId?:string){
  if(writing.current||!data)return;
  const selected=data.reviewed?.find(v=>v.messageId+":"+v.messageVersion===review),party=data.sponsors?.find(v=>JSON.stringify([v.channelId,v.accountUserId])===sponsor);
  if(action!=="reconcile"&&(!selected||!party)){setError("Select a reviewed placement and sponsor.");return;}
  const controller=new AbortController();writing.current=controller;const timer=setTimeout(()=>controller.abort(),15000);
  setWorking(true);setError("");setNotice("");
  try{
   const body=action==="reconcile"?{action,contractId}:{action,...selected,sponsorAccountUserId:party!.accountUserId,sponsorChannelId:party!.channelId,...(action==="link"?{nativeOrderId:Number(order)}:{})};
   // Display-only headline is never submitted as authoritative creative.
   if("headline" in body)delete body.headline;
   const response=await fetch(endpoint,{method:"POST",signal:controller.signal,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
   if(!response.ok)throw new Error();
   const result=await response.json() as Record<string,unknown>;if(writing.current!==controller||controller.signal.aborted)return;
   if(action==="prepare"){if(typeof result.reference!=="string"||!/^tngo:advertising:test:[a-f0-9]{64}$/.test(result.reference))throw new Error();setReference(result.reference);}
   else {
    if(result.status==="pending"){
     if(typeof result.requestId!=="string"||!/^ad_request_[a-f0-9]{64}$/.test(result.requestId))throw new Error();
     setNotice("Reconciliation queued. Refresh to see the confirmed result.");
    }else{
     if(typeof result.contractId!=="string"||typeof result.observationId!=="string")throw new Error();
     setNotice("Accounting evidence saved. This does not publish the placement or release a payout.");
    }
    setReference("");await load();
   }
  }catch{
   if(writing.current===controller){setData(null);setReference("");setError("The request could not be confirmed. Refresh the records before retrying.");}
  }finally{clearTimeout(timer);if(writing.current===controller){writing.current=null;setWorking(false);}}
 }
 return <main className="adAccounting">
  <header><div><a href={owner?"/studio/partners":"/account"}>← {owner?"Partner messages":"Your account"}</a><p className="studioKicker">ADVERTISING</p><h1>{owner?"Advertising accounting":"Your advertising"}</h1>
   <p>Review payment and refund records for the exact approved placement.</p></div>
   <button disabled={loading||working} onClick={()=>{setError("");setNotice("");void load();}}>Refresh</button></header>
  {error&&<p role="alert" className="adAccountingError">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {loading&&<p role="status">Loading advertising records…</p>}
  {data&&<>
   <p className="adAccountingNote">Test payments · 18% of gross revenue before costs. Invoices and taxes stay on the accounting record. Disputed payments remain held; reconciliation does not release payouts.</p>
   {owner&&<section><h2>Link a reviewed placement</h2>
    <p>{data.canReconcile?"Use the reviewed placement reference on its Odoo order, then link the order for reconciliation.":"Native payment reconciliation is not connected. Saved accounting records remain available."}</p>
    <fieldset disabled={working||!data.canReconcile}>
     <label>Reviewed placement<select value={review} onChange={e=>{setReview(e.target.value);setReference("");}}><option value="">Choose a placement</option>{data.reviewed?.map(v=><option key={v.messageId+":"+v.messageVersion} value={v.messageId+":"+v.messageVersion}>{v.headline} · revision {v.messageVersion}</option>)}</select></label>
     <label>Sponsor contact<select value={sponsor} onChange={e=>{setSponsor(e.target.value);setReference("");}}><option value="">Choose a sponsor</option>{data.sponsors?.map(v=><option key={JSON.stringify([v.channelId,v.accountUserId])} value={JSON.stringify([v.channelId,v.accountUserId])}>{v.channelName} · {v.email}</option>)}</select></label>
     <button type="button" onClick={()=>void send("prepare")}>Prepare order reference</button>
     {reference&&<p className="adAccountingReference"><b>Odoo customer reference</b><code>{reference}</code></p>}
     <label>Odoo order ID<input type="number" min={1} step={1} value={order} onChange={e=>setOrder(e.target.value)}/></label>
     <button type="button" disabled={!reference||!Number.isSafeInteger(Number(order))||Number(order)<1} onClick={()=>void send("link")}>Link and reconcile</button>
    </fieldset>
   </section>}
   {owner&&data.requests&&<section aria-labelledby="ad-reconciliation-requests">
    <h2 id="ad-reconciliation-requests">Reconciliation requests</h2>
    {!data.requests.records.length?<p>No reconciliation requests yet.</p>:<ul>{data.requests.records.map(r=><li key={r.requestId}>
     <strong>{r.headline}</strong><p>Revision {r.messageVersion} · {r.action==="link"?"Link order":"Reconcile payment"} · {r.status==="completed"?"Completed":"Queued"}</p>
     <small>Requested {new Date(r.requestedAt).toLocaleString()}</small>
    </li>)}</ul>}
    {data.requests.hasMore&&<p>Showing the latest 50 requests.</p>}
   </section>}
   <section><h2>Placement records</h2>
    {!data.records.length?<p>No advertising accounting records are available for this account.</p>:<div className="adAccountingRecords">{data.records.map(r=><article key={r.contractId}>
     <h3>{r.headline}</h3><p>Reviewed revision {r.messageVersion}{!r.currentReviewedRevision?" · creative subsequently changed or withdrawn":""}</p>
     <dl><div><dt>Payment</dt><dd>{labels[r.paymentState]??"Unavailable"}</dd></div><div><dt>Gross</dt><dd>{money(r.grossMinor,r.currency)}</dd></div>
      <div><dt>Paid</dt><dd>{money(r.paidMinor,r.currency)}</dd></div><div><dt>Refunded</dt><dd>{money(r.refundedMinor,r.currency)}</dd></div>
      <div><dt>TNGo share</dt><dd>{money(r.platformMinor,r.currency)}</dd></div><div><dt>Participant share</dt><dd>{money(r.participantMinor,r.currency)}</dd></div></dl>
     {r.settlement==="held"&&<p>Settlement held while this payment is disputed.</p>}
     {r.observedAt&&<p>Last reconciled {new Date(r.observedAt).toLocaleString()}</p>}
     {owner&&data.canReconcile&&<button disabled={working} onClick={()=>void send("reconcile",r.contractId)}>Reconcile payment</button>}
    </article>)}</div>}
    {data.hasMore&&<p>Showing the 50 most recent records.</p>}
   </section>
  </>}
 </main>;
}
