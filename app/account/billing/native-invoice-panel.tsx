"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useAuth} from "@clerk/react";
import {useCustomerSessionEnabled} from "../account-panel";
import {validCreatorInvoiceHistory,type CreatorInvoiceHistory} from "../../../lib/domain/creator-invoice-history";
const money=(minor:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(minor/100);
const MAX_BYTES=4*1024*1024;
export default function NativeInvoicePanel(){
 return useCustomerSessionEnabled()?<ClerkInvoices/>:<NativeInvoiceWorkspace/>;
}
function ClerkInvoices(){
 const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
 if(!isLoaded)return <p role="status">Checking your invoice account…</p>;
 if(!isSignedIn||!userId||!sessionId)return <p>Sign in to view your invoices.</p>;
 return <NativeInvoiceWorkspace key={JSON.stringify([userId,sessionId])}/>;
}
export function NativeInvoiceWorkspace(){
 const [data,setData]=useState<CreatorInvoiceHistory|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null),download=useRef<AbortController|null>(null),alive=useRef(false);
 const load=useCallback(async()=>{
  active.current?.abort();const controller=new AbortController();active.current=controller;setData(null);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch("/api/account/invoices",{cache:"no-store",signal:controller.signal});if(!response.ok)throw Error();
   const value:unknown=await response.json();if(!validCreatorInvoiceHistory(value))throw Error();if(alive.current&&active.current===controller&&!controller.signal.aborted)setData(value);
  }catch{if(alive.current&&active.current===controller)setError("Invoice records could not load. Refresh to try again.");}
  finally{clearTimeout(timer);}
 },[]);
 useEffect(()=>{alive.current=true;
  // eslint-disable-next-line react-hooks/set-state-in-effect
  void load();return()=>{alive.current=false;active.current?.abort();active.current=null;download.current?.abort();download.current=null;};
 },[load]);
 async function getDocument(invoiceId:string){
  if(download.current||!data)return;
  const controller=new AbortController();download.current=controller;const timer=setTimeout(()=>controller.abort(),30000);
  setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch("/api/account/invoices/"+encodeURIComponent(invoiceId)+"/document",{method:"POST",cache:"no-store",signal:controller.signal});
   if(!response.ok){
    const result=await response.json().catch(()=>({})) as {code?:string};
    const code=String(result.code);
    if(response.status===401||response.status===403||response.status===404)setData(null);
    throw Error(code==="CREATOR_DOCUMENTS_NOT_CONFIGURED"?"Invoice downloads are not connected yet."
     :code==="CREATOR_DOCUMENT_UNAVAILABLE"?"The invoice PDF is not available right now. Refresh and try again."
     :code==="CREATOR_DOCUMENT_NOT_POSTED"?"A posted invoice is required before a PDF can be downloaded."
     :code==="CREATOR_DOCUMENT_RECONCILIATION_REQUIRED"||code==="CREATOR_DOCUMENT_CHANGED"?"The invoice changed. Refresh invoices before trying again."
     :"The invoice PDF could not be verified. Refresh and try again.");
   }
   if(response.headers.get("content-type")!=="application/pdf"||!response.body)throw Error("The invoice PDF could not be verified.");
   const size=response.headers.get("content-length");
   if(!size||!/^\d+$/.test(size)||Number(size)<1||Number(size)>MAX_BYTES)throw Error("The invoice PDF could not be verified.");
   const reader=response.body.getReader(),parts:Uint8Array<ArrayBuffer>[]= [];let length=0;
   try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>MAX_BYTES)throw Error("The invoice PDF is too large.");parts.push(new Uint8Array(part.value));}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(length!==Number(size))throw Error("The invoice PDF could not be verified.");
   if(!alive.current||download.current!==controller||controller.signal.aborted)return;
   const url=URL.createObjectURL(new Blob(parts,{type:"application/pdf"})),link=document.createElement("a");
   link.href=url;link.download="tngo-creator-test-invoice-"+invoiceId+".pdf";link.rel="noreferrer";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setNotice("Invoice PDF download started.");
  }catch(value){if(alive.current&&download.current===controller)setError(value instanceof Error?value.message:"The invoice PDF could not be downloaded.");}
  finally{clearTimeout(timer);if(alive.current&&download.current===controller){download.current=null;setBusy(false);}}
 }
 return <section className="creatorBilling" aria-labelledby="billing-native-invoices"><div className="creatorBillingHeading">
  <h2 id="billing-native-invoices">Creator invoices</h2><button type="button" disabled={busy} onClick={()=>{setError("");setNotice("");void load();}}>Refresh invoices</button></div>
  <p>Download your Creator subscription invoices and check their payment status.</p>
  {error&&<p role="alert" className="billingNotice">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data&&!error&&<p role="status">Loading invoice records…</p>}
  {data&&(!data.records.length?<p>No Creator invoice records are available yet.</p>:<ul>{data.records.map(record=><li key={record.invoiceId}>
   {record.native?<><div><h3>{record.native.number??"Invoice awaiting a number"}</h3>
    <p>{record.native.state==="posted"?"Invoice issued":record.native.state==="cancel"?"Invoice canceled":"Draft invoice"}</p>
    <p>{data.sourceKind==="odoo_native_unpaid"?"Invoice unpaid.":record.native.reconciliation==="matched"?"Payment records verified.":record.native.reconciliation==="held"?"Payment status needs review.":"Payment status is being checked."}</p>
    {record.status==="source_changed"&&<p>A newer payment update is being checked.</p>}<small>Last checked <time dateTime={record.native.observedAt}>{new Date(record.native.observedAt).toLocaleString()}</time></small></div>
    <div><strong>{money(record.native.totalMinor)}</strong><span>USD · test invoice</span><span>Amount due: {money(record.native.residualMinor)}</span><span>Credit notes: {money(record.native.refundedMinor)}</span>
     {data.sourceKind==="odoo_native_unpaid"&&"storedPdfAvailable" in record.native&&record.native.storedPdfAvailable===false?<span>Invoice PDF is not available.</span>:record.status==="observed"&&record.native.state==="posted"&&<button type="button" disabled={busy} onClick={()=>void getDocument(record.invoiceId)}>Download invoice PDF</button>}</div></>
    :<div><h3>Invoice not linked</h3><p>A confirmed invoice is not available for this subscription period yet.</p></div>}
  </li>)}</ul>)}
  {data?.hasMore&&<p>Showing your latest 50 invoice records.</p>}
 </section>;
}
