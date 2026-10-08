"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import { DraftReview } from "./draft-review";
import { accountId, amount, appId, creditResponse, money, previewResponse, recoveryId, recoveryGrantFor, matchesRecoveryGrant, refundResponse, validDate, type Credit, type Preview, type Refund, type RecoveryGrant } from "./review-contract";
import "./merchandise.css";

type Target = "order" | "refund" | "credit";
type Active = { controller: AbortController; timer: ReturnType<typeof setTimeout> };
type Selection = { included: boolean; quantity: string; unitPrice: string };
const names = {order:"Order ID",refund:"Refund operation ID",credit:"Credit operation ID"};
const phaseLabels: Record<string,string> = {reviewed:"Refund review saved",native_claimed:"Refund prepared",provider_observed:"Provider outcome recorded",accounting_verified:"Accounting verified",request_retained:"Credit allocation saved",draft_claimed:"Draft requires review",review_approved:"Exact draft approved",applied:"Applied — awaiting verification"};
const reasonValid = (value: string) => value.trim().length > 0 && value.trim().length <= 500 && !/[\x00-\x1f\x7f]/.test(value);
export function MerchandiseReviewPanel() {
 const enabled = useCustomerSessionEnabled();
 return enabled ? <ClerkMerchandiseReview /> : <MerchandiseTargets />;
}
function ClerkMerchandiseReview() {
 const {isLoaded,isSignedIn,userId,sessionId} = useAuth();
 if (!isLoaded) return <p role="status">Checking your account…</p>;
 if (!isSignedIn || !userId || !sessionId) return <p role="status">Owner access is required.</p>;
 return <MerchandiseTargets key={JSON.stringify([userId,sessionId])} />;
}
function MerchandiseTargets() {
 const [account,setAccount] = useState(""), [kind,setKind] = useState<Target>("order"), [target,setTarget] = useState("");
 return <main className="merchReview"><header><p className="merchKicker">Operations Studio · Owner only</p><h1>Merchandise refunds &amp; credits</h1><p>Review a test refund, choose its invoice allocation, approve the exact draft, and verify the accounting. Each action is submitted separately.</p><span className="merchBadge">Test payments</span></header>
  <section className="merchCard" aria-labelledby="merch-target-heading"><h2 id="merch-target-heading">Choose a review</h2><p>Use the application account and operation references. Changing the target clears the current review.</p><div className="merchFields">
   <label>Account user ID<input autoComplete="off" spellCheck={false} value={account} onChange={e=>setAccount(e.target.value)} placeholder="clerk:user_…" maxLength={191}/></label>
   <label>Review task<select aria-label="Review task" value={kind} onChange={e=>{setKind(e.target.value as Target);setTarget("");}}><option value="order">Start an order refund</option><option value="refund">Recover a refund</option><option value="credit">Recover a credit</option></select></label>
   <label>{names[kind]}<input autoComplete="off" spellCheck={false} value={target} onChange={e=>setTarget(e.target.value)} maxLength={80}/></label>
  </div></section>
  {accountId(account) && appId(target,kind) ? <ReviewWorkspace key={JSON.stringify([account,kind,target])} account={account} kind={kind} target={target}/> : <p role="status">Enter valid application references to open the review.</p>}
 </main>;
}
function ReviewWorkspace({account,kind,target}: {account:string;kind:Target;target:string}) {
 const [refund,setRefund] = useState<Refund|null>(null), [credit,setCredit] = useState<Credit|null>(null), [preview,setPreview] = useState<Preview|null>(null);
 const [refundId,setRefundId] = useState(kind === "refund" ? target : ""), [creditId,setCreditId] = useState(kind === "credit" ? target : "");
 const [version,setVersion] = useState(""), [refundAmount,setRefundAmount] = useState(""), [refundReason,setRefundReason] = useState(""), [refundReviewed,setRefundReviewed] = useState(false);
 const [date,setDate] = useState(""), [creditReason,setCreditReason] = useState(""), [lines,setLines] = useState<Record<string,Selection>>({}), [allocationReviewed,setAllocationReviewed] = useState(false);
 const [draftReason,setDraftReason] = useState(""), [draftReviewed,setDraftReviewed] = useState(false);
 const [busy,setBusy] = useState(false), [hold,setHold] = useState(false), [error,setError] = useState(""), [notice,setNotice] = useState(""), [requestId,setRequestId] = useState("");
 const [observationNeedsStatus,setObservationNeedsStatus] = useState(true);
 const observationVersion = useRef<number|null>(null);
 const [recovery,setRecovery] = useState<RecoveryGrant|null>(null);
 const recoveryReady = useRef<RecoveryGrant|null>(null);
 const active = useRef<Active|null>(null), mounted = useRef(true);
 useEffect(()=>{ mounted.current = true; return ()=>{mounted.current = false;const op=active.current;active.current=null;if(op){clearTimeout(op.timer);op.controller.abort();}}; },[]);
 const blocked = busy || hold || Boolean(refund?.pending || credit?.pending);
 async function perform(type:"refund"|"credit", action:string, input:Record<string,unknown>, intent:"step"|"recover"|"observe"="step") {
  if(active.current || !mounted.current)return;
  if(action !== "get") {
   if(intent === "observe") {
    if(type !== "refund" || action !== "advance" || !refund || !(refund.phase === "accounting_verified" || refund.phase === "provider_observed" && !refund.pending) || observationVersion.current !== refund.version || input.operationId !== refund.operationId || input.expectedVersion !== refund.version)return;
   } else if(intent === "recover") {
    if(action !== "advance" || !matchesRecoveryGrant(recoveryReady.current,type,type === "refund" ? refund : credit,type === "refund" ? input.operationId : input.creditOperationId,input.expectedVersion))return;
   } else if(blocked)return;
  }
  const controller = new AbortController();
  const op:Active = {controller,timer:setTimeout(()=>{
   if(active.current !== op)return;active.current=null;controller.abort();setBusy(false);setHold(true);setPreview(null);setDraftReviewed(false);setAllocationReviewed(false);setError("The result is unconfirmed. Check saved status before taking another action.");
  },20000)};
  active.current=op;recoveryReady.current=null;setRecovery(null);observationVersion.current=null;setObservationNeedsStatus(true);setBusy(true);setError("");setNotice("");setDraftReviewed(false);
  const current=()=>mounted.current && active.current===op && !controller.signal.aborted;
  try {
   let expectedId = type === "refund" ? String(input.operationId ?? "") : String(input.creditOperationId ?? "");
   if(action === "begin"){
    const key=crypto.randomUUID();input={...input,requestId:key};setRequestId(key);
    expectedId=await recoveryId(type,type === "refund" ? target : String(input.refundOperationId),key);
    if(!current())return;if(type === "refund")setRefundId(expectedId);else setCreditId(expectedId);
   }
   const response=await fetch(type === "refund" ? "/api/studio/merchandise-refunds" : "/api/studio/merchandise-credits",{method:"POST",cache:"no-store",redirect:"error",signal:controller.signal,headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action,accountUserId:account,...input})});
   const raw=await response.text();if(!current())return;
   let value:unknown=null;try{if(raw.length<=100000)value=JSON.parse(raw);}catch{}
   if(!response.ok){
    if(response.status===401||response.status===403){setRefund(null);setCredit(null);setPreview(null);throw Error("Owner access is no longer available. Sign in again before continuing.");}
    const code=value && typeof value === "object" && "code" in value ? value.code : null;
    if(response.status===503 && ["NATIVE_REFUND_NOT_CONFIGURED","NATIVE_CREDIT_NOT_CONFIGURED"].includes(String(code)))throw Error("This test workflow is not configured. No result was confirmed. Check saved status after configuration is available.");
    throw Error(response.status===409 ? "The saved operation, source or review changed. Check saved status; no next step was submitted automatically." : "The result could not be confirmed. Check saved status before taking another action.");
   }
   if(action === "preview"){
    const data=previewResponse(value);
    if(!data || data.refundOperationId!==refund?.operationId || data.refundVersion!==refund.version)throw Error("The invoice preview could not be verified. Check the refund status again.");
    setPreview(data);setLines({});setDate("");setCreditReason("");setAllocationReviewed(false);setHold(false);setNotice("Select the invoice lines, amounts and accounting date to review.");return;
   }
   if(type === "refund"){
    const data=refundResponse(value);
    if(!data || data.operationId!==expectedId || kind==="order" && data.orderId!==target || refund && (data.orderId!==refund.orderId || data.version<refund.version))throw Error("The saved refund identity could not be verified. Check saved status again.");
    setRefund(data);setRefundId(data.operationId);setCredit(null);setPreview(null);setAllocationReviewed(false);setHold(data.pending);
    const canObserve=data.phase === "accounting_verified" || data.phase === "provider_observed" && !data.pending;
    observationVersion.current=canObserve ? data.version : null;setObservationNeedsStatus(!canObserve);
    const grant=recoveryGrantFor(type,action,data);recoveryReady.current=grant;setRecovery(grant);
    setNotice(data.pending ? grant ? "The saved step was interrupted. You may explicitly recover it using the saved operation." : data.phase === "accounting_verified" ? "The last provider check is unresolved. You can check saved status or explicitly check the current provider outcome." : "An operation is in progress or its outcome is uncertain. Only saved-status checks are available." : phaseLabels[data.phase]);
   }else{
    const data=creditResponse(value,credit);
    if(!data || data.creditOperationId!==expectedId || refund && (data.refundOperationId!==refund.operationId || data.orderId!==refund.orderId) || credit && (data.refundOperationId!==credit.refundOperationId || data.orderId!==credit.orderId || data.version<credit.version))throw Error("The saved credit identity could not be verified. Check saved status again.");
    if(data.draftReview){
     const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(data.draftReview.snapshot)));
     if(!current())return;
     if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")!==data.draftReview.snapshotSha256)throw Error("The accounting snapshot could not be verified. Check saved status again.");
    }
    setCredit(data);setCreditId(data.creditOperationId);setDraftReason("");setHold(data.pending || Boolean(data.accounting?.held));
    if(data.phase === "accounting_verified")setRefund(null);
    const grant=recoveryGrantFor(type,action,data);recoveryReady.current=grant;setRecovery(grant);
    setNotice(data.pending ? grant ? "The saved step was interrupted. You may explicitly recover it using the saved operation." : "An operation is in progress or its outcome is uncertain. Only saved-status checks are available." : data.accounting?.held ? "Accounting was verified, but the current provider or settlement status needs attention. Check saved status before continuing." : phaseLabels[data.phase]);
   }
  }catch(reason){if(current()){setError(reason instanceof Error ? reason.message : "This review is unavailable.");setHold(true);setPreview(null);setAllocationReviewed(false);setDraftReviewed(false);}}
  finally{clearTimeout(op.timer);if(active.current===op){active.current=null;setBusy(false);}}
 }
 const selected = (preview?.preview.lines ?? []).filter(line=>lines[line.lineKey]?.included);
 const validAllocation = Boolean(preview && selected.length && validDate(date) && date <= new Date().toISOString().slice(0,10) && reasonValid(creditReason) && allocationReviewed && selected.every(line=>{
  const row=lines[line.lineKey],n=Number(row.quantity),price=amount(row.unitPrice);return /^\d+(?:\.\d{1,6})?$/.test(row.quantity) && n>0 && n<=line.quantity && price!==null && price<=line.unitPriceMinor;
 }));
 function editLine(key:string,patch:Partial<Selection>){setLines(old=>({...old,[key]:{...(old[key] ?? {included:false,quantity:"",unitPrice:""}),...patch}}));setAllocationReviewed(false);}
 return <div aria-busy={busy}>
  {busy && <p role="status">Checking the current operation…</p>}{error && <p className="merchNotice" role="alert">{error}</p>}{notice && <p className="merchNotice" role="status">{notice}</p>}
  {hold && <p>Next steps are on hold. Use saved status or an explicitly available recovery control. A saved-status check does not retry a payment or apply accounting.</p>}
  <div className="merchActions">{refundId && <button type="button" className="merchSecondary" disabled={busy} onClick={()=>void perform("refund","get",{operationId:refundId})}>Check saved refund status</button>}{creditId && <button type="button" className="merchSecondary" disabled={busy} onClick={()=>void perform("credit","get",{creditOperationId:creditId})}>Check saved credit status</button>}</div>
  {requestId && <p className="merchReference">Review request: {requestId}</p>}{refundId && <p className="merchReference">Refund operation: {refundId}</p>}{creditId && <p className="merchReference">Credit operation: {creditId}</p>}
  {kind === "order" && !refund && <section className="merchCard"><h2>Review refund amount</h2><div className="merchFields">
   <label>Current order version<input type="number" min="1" step="1" value={version} disabled={blocked || Boolean(refundId)} onChange={e=>{setVersion(e.target.value);setRefundReviewed(false);}}/></label>
   <label>Refund amount (USD)<input inputMode="decimal" value={refundAmount} disabled={blocked || Boolean(refundId)} onChange={e=>{setRefundAmount(e.target.value);setRefundReviewed(false);}} placeholder="0.00"/></label>
   <label>Refund reason<textarea maxLength={500} value={refundReason} disabled={blocked || Boolean(refundId)} onChange={e=>{setRefundReason(e.target.value);setRefundReviewed(false);}}/></label>
  </div><label className="merchCheck"><input type="checkbox" checked={refundReviewed} disabled={blocked || Boolean(refundId)} onChange={e=>setRefundReviewed(e.target.checked)}/>I reviewed this order, version and test refund amount.</label>
  <button type="button" disabled={blocked || Boolean(refundId) || !refundReviewed || !/^\d+$/.test(version) || !Number.isSafeInteger(Number(version)) || Number(version)<1 || !amount(refundAmount) || !reasonValid(refundReason)} onClick={()=>void perform("refund","begin",{orderId:target,expectedOrderVersion:Number(version),amountMinor:amount(refundAmount),reason:refundReason.trim()})}>Save refund review</button></section>}
  {refund && <section className="merchCard"><h2>{phaseLabels[refund.phase]}</h2><dl className="merchFacts"><div><dt>Order</dt><dd>{refund.orderId}</dd></div><div><dt>Saved version</dt><dd>{refund.version}</dd></div><div><dt>Provider outcome</dt><dd>{refund.providerStatus?.replaceAll("_"," ") ?? "Not requested"}</dd></div></dl>
   {refund.phase === "accounting_verified" && <><p>Check the provider&apos;s current outcome for this saved refund. This does not issue another refund or apply accounting.</p><button disabled={busy || observationNeedsStatus} onClick={()=>void perform("refund","advance",{operationId:refund.operationId,expectedVersion:refund.version},"observe")}>Check current provider outcome</button>{observationNeedsStatus && !busy && <p>Check saved refund status before attempting another provider-outcome check.</p>}</>}
   {refund.phase === "provider_observed" && !refund.pending && <><button disabled={busy || observationNeedsStatus} onClick={()=>void perform("refund","advance",{operationId:refund.operationId,expectedVersion:refund.version},"observe")}>Check refund outcome</button>{observationNeedsStatus && !busy && <p>Check saved refund status before checking the outcome again.</p>}</>}
   {refund.pending && ["reviewed","native_claimed","provider_observed"].includes(refund.phase) && <><p>An interrupted step can be recovered only after a saved-status check confirms it is available. Recovery may contact the provider using this saved refund.</p><button disabled={busy || !matchesRecoveryGrant(recovery,"refund",refund,refund.operationId,refund.version)} onClick={()=>void perform("refund","advance",{operationId:refund.operationId,expectedVersion:refund.version},"recover")}>Recover interrupted step</button></>}
   {refund.phase === "reviewed" && <button disabled={blocked} onClick={()=>void perform("refund","advance",{operationId:refund.operationId,expectedVersion:refund.version})}>Prepare test refund</button>}
   {refund.phase === "native_claimed" && <button disabled={blocked} onClick={()=>void perform("refund","advance",{operationId:refund.operationId,expectedVersion:refund.version})}>Process test refund</button>}
   {refund.phase === "provider_observed" && refund.providerStatus !== "succeeded" && <p>The provider outcome needs attention. Check saved status before continuing; credit allocation is unavailable.</p>}
   {refund.phase === "provider_observed" && refund.providerStatus === "succeeded" && !credit && !creditId && <button disabled={blocked} onClick={()=>void perform("credit","preview",{refundOperationId:refund.operationId,expectedRefundVersion:refund.version})}>Load invoice for credit allocation</button>}
  </section>}
  {preview && !credit && <section className="merchCard"><h2>Allocate invoice credit</h2><dl className="merchFacts"><div><dt>Invoice</dt><dd>{preview.preview.invoice.number}</dd></div><div><dt>Invoice date</dt><dd>{preview.preview.invoice.date}</dd></div><div><dt>Invoice total</dt><dd>{money(preview.preview.invoice.totalMinor)}</dd></div><div><dt>Succeeded refund</dt><dd>{money(preview.preview.refundAmountMinor)}</dd></div></dl>
   <p>Choose the credited quantity and unit price for each included line. Original discounts and taxes are shown below; verify the exact resulting amounts in the accounting draft.</p>
   {preview.preview.lines.map((line,i)=><article className="merchLine" key={line.lineKey}><h3>{line.description}</h3><dl className="merchFacts">{[["Original quantity",line.quantity],["Original unit price",money(line.unitPriceMinor)],["Discount",line.discountPercent+"%"],["Subtotal",money(line.subtotalMinor)],["Tax",money(line.taxMinor)],["Line total",money(line.totalMinor)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <label className="merchCheck"><input type="checkbox" disabled={blocked} checked={lines[line.lineKey]?.included ?? false} onChange={e=>editLine(line.lineKey,{included:e.target.checked})}/>Include invoice line {i+1}</label><div className="merchFields">
    <label>Credit quantity for line {i+1}<input inputMode="decimal" disabled={blocked || !lines[line.lineKey]?.included} value={lines[line.lineKey]?.quantity ?? ""} onChange={e=>editLine(line.lineKey,{quantity:e.target.value})}/></label>
    <label>Credit unit price for line {i+1} (USD)<input inputMode="decimal" disabled={blocked || !lines[line.lineKey]?.included} value={lines[line.lineKey]?.unitPrice ?? ""} onChange={e=>editLine(line.lineKey,{unitPrice:e.target.value})}/></label></div>
   </article>)}
   <div className="merchFields"><label>Accounting date<input type="date" max={new Date().toISOString().slice(0,10)} value={date} disabled={blocked} onChange={e=>{setDate(e.target.value);setAllocationReviewed(false);}}/></label><label>Credit allocation reason<textarea maxLength={500} value={creditReason} disabled={blocked} onChange={e=>{setCreditReason(e.target.value);setAllocationReviewed(false);}}/></label></div>
   <label className="merchCheck"><input type="checkbox" checked={allocationReviewed} disabled={blocked} onChange={e=>setAllocationReviewed(e.target.checked)}/>I reviewed the selected lines, amounts and accounting date.</label>
   <button disabled={blocked || !validAllocation} onClick={()=>void perform("credit","begin",{refundOperationId:preview.refundOperationId,expectedRefundVersion:preview.refundVersion,reason:creditReason.trim(),allocation:{sourceFingerprint:preview.preview.sourceFingerprint,date,reviewed:true,lines:selected.map(line=>({lineKey:line.lineKey,quantity:Number(lines[line.lineKey].quantity),unitPriceMinor:amount(lines[line.lineKey].unitPrice)}))}})}>Save credit allocation</button>
  </section>}
  {credit && <section className="merchCard"><h2>{phaseLabels[credit.phase]}</h2><p>Saved credit version {credit.version}</p><p className="merchReference">Order: {credit.orderId}<br/>Refund: {credit.refundOperationId}</p>
   {credit.pending && ["request_retained","review_approved"].includes(credit.phase) && <><p>An interrupted step can be recovered only after a saved-status check confirms it is available. Recovery resumes this saved credit step and may contact the accounting service.</p><button disabled={busy || !matchesRecoveryGrant(recovery,"credit",credit,credit.creditOperationId,credit.version)} onClick={()=>void perform("credit","advance",{creditOperationId:credit.creditOperationId,expectedVersion:credit.version},"recover")}>Recover interrupted step</button></>}
   {credit.phase === "request_retained" && <button disabled={blocked} onClick={()=>void perform("credit","advance",{creditOperationId:credit.creditOperationId,expectedVersion:credit.version})}>Create draft credit</button>}
   {credit.draftReview && <DraftReview snapshot={credit.draftReview.snapshot} hash={credit.draftReview.snapshotSha256}/>}
   {credit.phase === "draft_claimed" && credit.draftReview && <><label>Draft approval reason<textarea value={draftReason} maxLength={500} disabled={blocked} onChange={e=>{setDraftReason(e.target.value);setDraftReviewed(false);}}/></label><label className="merchCheck"><input type="checkbox" disabled={blocked} checked={draftReviewed} onChange={e=>setDraftReviewed(e.target.checked)}/>I reviewed this exact draft, its lines, taxes and journal entries.</label><button disabled={blocked || !draftReviewed || !reasonValid(draftReason)} onClick={()=>void perform("credit","reviewDraft",{creditOperationId:credit.creditOperationId,expectedVersion:credit.version,snapshotSha256:credit.draftReview!.snapshotSha256,requestId:crypto.randomUUID(),reason:draftReason.trim(),reviewed:true})}>Approve exact draft</button></>}
   {credit.phase === "review_approved" && <><p>The exact saved draft has been approved. Apply it only when ready.</p><button disabled={blocked} onClick={()=>void perform("credit","advance",{creditOperationId:credit.creditOperationId,expectedVersion:credit.version})}>Apply approved credit</button></>}
   {credit.phase === "applied" && <><p>The credit was applied. Verify the accounting and update the order with a separate action.</p><button disabled={blocked} onClick={()=>void perform("credit","finalize",{creditOperationId:credit.creditOperationId,expectedVersion:credit.version})}>Verify accounting</button></>}
   {credit.phase === "accounting_verified" && credit.accounting && <section aria-labelledby="merch-accounting-heading"><h3 id="merch-accounting-heading">Verified accounting result</h3><dl className="merchFacts">
    <div><dt>Order status at verification</dt><dd>{credit.accounting.status === "refunded" ? "Refunded" : "Partially refunded"}</dd></div><div><dt>Order version at verification</dt><dd>{credit.accounting.orderVersion}</dd></div><div><dt>Refunded total at verification</dt><dd>{money(credit.accounting.refundedMinor)}</dd></div><div><dt>Current provider outcome</dt><dd>{credit.providerStatus.replaceAll("_"," ")}</dd></div><div><dt>Review hold</dt><dd>{credit.accounting.held ? "Needs attention" : "No hold reported"}</dd></div>
   </dl><p>These order values were saved at verification and may differ from later order totals. Check saved credit status to recover this result and its latest recorded provider outcome.</p>{credit.accounting.held && <p role="alert">The current provider or settlement status requires attention. Saved accounting verification does not clear this hold.</p>}</section>}
  </section>}
 </div>;
}
