import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof}),refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const credit=await load("lib/server/odoo-online-merchandise-credit.ts",{...policy,...refund,...proof});
const {createMerchandiseCreditNativeSource,CREDIT_NATIVE_SOURCE_FIELDS}=await load("lib/server/merchandise-credit-native-source.ts",{...policy,...refund,...credit});
const captured=JSON.parse(fs.readFileSync(new URL("./support/merchandise-credit-native-source-records.json",import.meta.url),"utf8"));
const id=v=>Array.isArray(v)?v[0]:v;
function fixture(){
 const f=structuredClone(captured);f.calls=[];f.reads=[];f.reverse=false;f.onNative=null;f.onProvider=null;
 f.row=(model,n)=>f.records[model].find(r=>r.id===n);
 f.order=()=>f.records["sale.order"][0];
 f.child=()=>f.row("payment.transaction",f.retained.result.refundTransactionId);
 f.payment=()=>f.row("account.payment",id(f.child().payment_id));
 f.invoice=()=>f.row("account.move",f.retained.request.expected.invoiceId);
 f.product=()=>f.records["account.move.line"].find(r=>id(r.move_id)===f.invoice().id&&r.display_type==="product");
 f.target=()=>f.records["account.move.line"].find(r=>id(r.move_id)===id(f.payment().move_id)&&id(r.account_id)===id(f.payment().destination_account_id));
 f.rpc=async(model,method,args)=>{
  assert.ok(["read","search_read"].includes(method));assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true});
  f.calls.push({model,method,args:structuredClone(args)});await f.onNative?.(model,method,args);
  let rows;
  if(method==="read"){assert.deepEqual(args.fields,[...CREDIT_NATIVE_SOURCE_FIELDS[model]]);assert.ok(args.ids.length<=100);rows=f.records[model].filter(r=>args.ids.includes(r.id));}
  else {assert.equal(model,"account.move");assert.deepEqual(args.fields,["id"]);assert.equal(args.limit,2);assert.equal(args.order,"id asc");assert.deepEqual(args.domain,[["company_id","=",1],["reversed_entry_id","=",f.retained.request.expected.invoiceId],["ref","=",f.retained.request.expected.operationKey.replace(":refund:",":credit:")]]);rows=f.records[model].filter(r=>args.domain.every(([field,op,value])=>op==="="&&id(r[field])===value)).slice(0,args.limit);}
  rows=rows.map(r=>Object.fromEntries(["id",...args.fields].map(k=>[k,r[k]])));if(f.reverse)rows.reverse();return structuredClone(rows);
 };
 f.stripeRead=async path=>{f.reads.push(path);await f.onProvider?.(path);assert.ok(Object.hasOwn(f.provider,path));return structuredClone(f.provider[path]);};
 f.secret=new Uint8Array(32).fill(7);
 f.options={rpc:f.rpc,stripeRead:f.stripeRead,providerId:f.retained.request.expected.providerId,stripeAccountId:f.retained.request.expected.stripeAccountId,lineKeySecret:f.secret};
 f.source=createMerchandiseCreditNativeSource(f.options);
 f.review=p=>({sourceFingerprint:p.sourceFingerprint,date:"2026-10-08",lines:[{lineKey:p.lines[0].lineKey,quantity:0.4,unitPriceMinor:2500}],reviewed:true});
 return f;
}
test("captured pinned native accounting builds bounded preview and explicit allocation request using only reads",async()=>{
 const f=fixture();assert.equal(f.actualProviderRequests,false);assert.match(f.provenance,/Actual pinned Odoo20/);
 const p=await f.source.preview(f.retained);assert.equal(p.refundAmountMinor,1000);assert.equal(p.currency,"USD");assert.equal(p.invoice.totalMinor,5000);assert.equal(p.lines.length,1);assert.equal(p.lines[0].quantity,2);assert.equal(p.lines[0].unitPriceMinor,2500);assert.equal(p.lines[0].description,"Synthetic service product");
 assert.equal(p.requiresAllocationReview,true);assert.equal(p.requiresDraftReview,true);assert.match(p.lines[0].lineKey,/^credit_line_[a-f0-9]{64}$/);assert.match(p.sourceFingerprint,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify(p),/nativeOrderId|paymentId|transactionId|invoiceId|client_secret|pi_synthetic|cus_synthetic/);
 const out=await f.source.prepare(f.retained,f.review(p));assert.equal(out.requiresDraftReview,true);assert.deepEqual(out.request.refund,f.retained.request);
 assert.deepEqual(out.request.expected,{refundTransactionId:f.retained.result.refundTransactionId,refundId:f.retained.result.refundId,paymentId:f.payment().id,date:"2026-10-08",lines:[[f.product().id,0.4,2500]]});
 assert.deepEqual(await credit.validateNativeCreditRequest(out.request),out.request);assert.equal(out.evidence.sourceFingerprint,p.sourceFingerprint);for(const key of ["nativeSha256","providerSha256","allocationReviewSha256"])assert.match(out.evidence[key],/^[a-f0-9]{64}$/);
 assert.ok(f.calls.length>20);assert.ok(f.calls.every(c=>["read","search_read"].includes(c.method)));assert.ok(f.reads.every(p=>/^\/v1\/(account|balance|payment_intents\/|charges\/|refunds\/)/.test(p)));
});
test("stable observations give stable keys and fingerprint regardless of row return order",async()=>{const f=fixture(),a=await f.source.preview(f.retained);f.reverse=true;assert.deepEqual(await f.source.preview(f.retained),a);});
test("HMAC secret is required, cloned, and rotation invalidates only opaque keys",async()=>{
 const f=fixture();assert.throws(()=>createMerchandiseCreditNativeSource({...f.options,lineKeySecret:new Uint8Array(31)}));const a=await f.source.preview(f.retained);f.secret.fill(9);assert.deepEqual(await f.source.preview(f.retained),a);
 const rotated=createMerchandiseCreditNativeSource(f.options),b=await rotated.preview(f.retained);assert.equal(a.sourceFingerprint,b.sourceFingerprint);assert.notEqual(a.lines[0].lineKey,b.lines[0].lineKey);await assert.rejects(rotated.prepare(f.retained,f.review(a)));
});
test("retained result substitutions reject before native or provider access",async t=>{
 for(const [key,value] of Object.entries({nativeOrderId:999999,parentTransactionId:999999,refundTransactionId:0,invoiceId:999999,requestSha256:"0".repeat(64),mode:"live",refundId:"bad",status:"pending",nativeState:"cancel"}))await t.test(key,async()=>{const f=fixture();f.retained.result[key]=value;await assert.rejects(f.source.preview(f.retained));assert.equal(f.calls.length,0);assert.equal(f.reads.length,0);});
});
test("retained request or configured provider/account substitutions reject before reads",async()=>{for(const change of [f=>f.retained.request.expected.amountMinor++,f=>f.options.providerId++,f=>f.options.stripeAccountId="acct_other"]){const f=fixture();change(f);const s=createMerchandiseCreditNativeSource(f.options);await assert.rejects(s.preview(f.retained));assert.equal(f.calls.length,0);}});
test("review requires explicit allocation, date, fingerprint and review flag",async t=>{
 for(const [name,change] of [["missing",()=>undefined],["not reviewed",r=>({...r,reviewed:false})],["no date",r=>({...r,date:undefined})],["invalid date",r=>({...r,date:"2026-02-30"})],["future date",r=>({...r,date:"2099-01-01"})],["no allocation",r=>({...r,lines:[]})],["extra native ID",r=>({...r,paymentId:123})]])await t.test(name,async()=>{const f=fixture(),p=await f.source.preview(f.retained);await assert.rejects(f.source.prepare(f.retained,change(f.review(p))));});
});
test("allocations cannot inject native IDs, substitute keys, duplicate or exceed original bounds",async t=>{
 for(const [name,change] of [["native ID",r=>r.lines[0].lineId=123],["foreign key",r=>r.lines[0].lineKey="credit_line_"+"0".repeat(64)],["duplicate",r=>r.lines.push({...r.lines[0]})],["excess quantity",r=>r.lines[0].quantity=3],["zero quantity",r=>r.lines[0].quantity=0],["negative quantity",r=>r.lines[0].quantity=-1],["excess precision",r=>r.lines[0].quantity=0.1234567],["excess price",r=>r.lines[0].unitPriceMinor=2501],["negative price",r=>r.lines[0].unitPriceMinor=-1],["fractional minor units",r=>r.lines[0].unitPriceMinor=1.1]])await t.test(name,async()=>{const f=fixture(),p=await f.source.preview(f.retained),r=f.review(p);change(r);await assert.rejects(f.source.prepare(f.retained,r));});
});
test("changed original invoice allocation makes previous review stale",async()=>{const f=fixture(),p=await f.source.preview(f.retained);f.product().name+=" revised";await assert.rejects(f.source.prepare(f.retained,f.review(p)),{code:"CREDIT_SOURCE_REVIEW_STALE"});});
test("independent native refund/payment/invoice evidence rejects substitution and consumption",async t=>{
 const cases=[
 ["claim request",f=>f.order().x_tngo_refund_claims[f.retained.request.expected.operationKey].request.requestSha256="0".repeat(64)],
 ["claim refund",f=>f.order().x_tngo_refund_claims[f.retained.request.expected.operationKey].refundId="re_other"],
 ["child foreign sale order",f=>f.child().sale_order_ids=[99999]],["child incomplete",f=>f.child().is_post_processed=false],["child pending",f=>f.child().state="pending"],["child amount",f=>f.child().amount=-9],
 ["child provider",f=>f.child().provider_reference="re_other"],["child original source",f=>f.child().source_transaction_id=[99999,"Foreign"]],
 ["payment supplier",f=>f.payment().partner_type="supplier"],["payment foreign transaction",f=>f.payment().payment_transaction_id=[99999,"Foreign"]],
 ["payment reconciled while invoice_ids remains empty",f=>f.payment().reconciled_invoice_ids=[99999]],["payment selected invoice",f=>f.payment().invoice_ids=[f.invoice().id]],
 ["payment consumed state",f=>f.payment().state="reconciled"],["payment amount",f=>f.payment().amount=9],
 ["receivable foreign customer",f=>f.target().partner_id=[99999,"Foreign"]],["original receivable foreign customer",f=>f.records["account.move.line"].find(r=>id(r.move_id)===f.invoice().id&&r.display_type==="payment_term").partner_id=[99999,"Foreign"]],["receivable residual",f=>f.target().amount_residual=9],["receivable partial match",f=>f.target().matched_credit_ids=[99999]],
 ["original unpaid",f=>f.invoice().payment_state="not_paid"],["original residual",f=>f.invoice().amount_residual=1],
 ["foreign original reconcile",f=>f.records["account.partial.reconcile"][0].credit_move_id=[99999,"Foreign"]],
 ["foreign sale line",f=>f.records["sale.order.line"][0].order_id=[99999,"Foreign"]],
 ["foreign company",f=>f.order().company_id=[3,"Foreign"]],["live provider",f=>f.records["payment.provider"][0].is_live=true],
 ["non-test order",f=>f.order().tngo_merchandise_test_order=false]
 ];
 for(const [name,change] of cases)await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.preview(f.retained));});
});
test("existing claimed or unclaimed deterministic credit rejects rebuilding",async t=>{
 for(const claimed of [true,false])await t.test(claimed?"receipt":"unclaimed native draft",async()=>{const f=fixture(),op=f.retained.request.expected.operationKey;if(claimed)f.order().x_tngo_credit_claims={[op]:{}};else f.records["account.move"].push({...f.invoice(),id:99999,reversed_entry_id:[f.invoice().id,"Original"],ref:op.replace(":refund:",":credit:")});await assert.rejects(f.source.preview(f.retained),{code:"CREDIT_SOURCE_ALREADY_CLAIMED"});});
});
test("independent provider evidence rejects failed, foreign, disputed or changed sources",async t=>{
 const cases=[["account",f=>f.provider["/v1/account"].id="acct_other"],["live",f=>f.provider["/v1/balance"].livemode=true],["PI customer",f=>f.provider["/v1/payment_intents/pi_synthetic"].customer="cus_other"],["dispute",f=>f.provider["/v1/charges/ch_synthetic"].disputed=true],["refunded amount",f=>f.provider["/v1/charges/ch_synthetic"].amount_refunded=0],["refund status",f=>f.provider["/v1/refunds/"+f.retained.result.refundId].status="pending"],["refund metadata",f=>f.provider["/v1/refunds/"+f.retained.result.refundId].metadata={}],["refund charge",f=>f.provider["/v1/refunds/"+f.retained.result.refundId].charge="ch_other"]];
 for(const [name,change] of cases)await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.preview(f.retained),{code:"CREDIT_SOURCE_PROVIDER_CHANGED"});});
});
test("fresh readback rejects native and provider drift",async()=>{
 const f=fixture();f.onNative=model=>{if(model==="sale.order"&&f.calls.filter(c=>c.model===model).length===2)f.order().write_date="2026-10-08 23:59:59";};await assert.rejects(f.source.preview(f.retained),{code:"CREDIT_SOURCE_CHANGED"});
 const g=fixture();g.onProvider=path=>{if(path==="/v1/account"&&g.reads.filter(p=>p===path).length===2)g.provider[path].id="acct_other";};await assert.rejects(g.source.preview(g.retained),{code:"CREDIT_SOURCE_PROVIDER_CHANGED"});
});
test("missing, duplicate, over-cap and malformed native observations fail closed",async t=>{
 const cases=[["missing product",f=>f.records["account.move.line"]=f.records["account.move.line"].filter(r=>r.id!==f.product().id)],["duplicate transaction",f=>f.records["payment.transaction"].push({...f.child()})],["invoice cap",f=>f.invoice().invoice_line_ids=Array.from({length:41},(_,i)=>i+1)],["claim cap",f=>f.order().x_tngo_refund_claims=Object.fromEntries(Array.from({length:21},(_,i)=>["op"+i,{}]))],["invalid revision",f=>f.order().write_date=false],["missing field",f=>delete f.payment().partner_type]];
 for(const [name,change] of cases)await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.preview(f.retained));});
});
test("caller mutation during reads cannot replace retained refund or allocation review",async()=>{
 const f=fixture(),p=await f.source.preview(f.retained),r=f.review(p),expectedId=f.product().id;
 f.onNative=()=>{f.retained.result.refundTransactionId=999999;r.lines[0].lineKey="foreign";r.date="2099-01-01";};
 const out=await f.source.prepare(f.retained,r);assert.equal(out.request.expected.refundTransactionId,captured.retained.result.refundTransactionId);assert.deepEqual(out.request.expected.lines,[[expectedId,0.4,2500]]);assert.equal(out.request.expected.date,"2026-10-08");
});
