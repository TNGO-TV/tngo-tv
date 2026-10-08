import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof}),refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const credit=await load("lib/server/odoo-online-merchandise-credit.ts",{...policy,...refund,...proof});
const {createMerchandiseCreditAccountingSource,CREDIT_ACCOUNTING_SOURCE_FIELDS}=await load("lib/server/merchandise-credit-accounting-source.ts",{...policy,...credit});
const captured=JSON.parse(fs.readFileSync(new URL("./support/merchandise-credit-accounting-source-records.json",import.meta.url),"utf8"));
const id=v=>Array.isArray(v)?v[0]:v;
function fixture(){
 const f=structuredClone(captured);f.calls=[];f.reads=[];f.reverse=false;f.onNative=null;f.onProvider=null;
 f.row=(model,n)=>f.records[model].find(r=>r.id===n);
 f.bundle=(prior=false)=>prior?f.input.priorCredits[0]:f.input;
 f.order=()=>f.records["sale.order"][0];
 f.child=(prior=false)=>f.row("payment.transaction",f.bundle(prior).result.refundTransactionId);
 f.payment=(prior=false)=>f.row("account.payment",f.bundle(prior).result.paymentId);
 f.credit=(prior=false)=>f.row("account.move",f.bundle(prior).result.creditId);
 f.invoice=()=>f.row("account.move",f.input.request.refund.expected.invoiceId);
 f.product=(prior=false)=>f.records["account.move.line"].find(r=>id(r.move_id)===f.credit(prior).id&&r.display_type==="product");
 f.receivable=(moveId)=>f.records["account.move.line"].find(r=>id(r.move_id)===moveId&&f.row("account.account",id(r.account_id))?.account_type==="asset_receivable");
 f.target=(prior=false)=>f.receivable(id(f.payment(prior).move_id));
 f.receipt=(prior=false)=>f.order().x_tngo_credit_claims[f.bundle(prior).request.refund.expected.operationKey];
 f.refund=(prior=false)=>f.provider["/v1/refunds/"+f.bundle(prior).result.refundId];
 f.rpc=async(model,method,args)=>{
  assert.ok(["read","search_read"].includes(method));assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true});
  f.calls.push({model,method,args:structuredClone(args)});await f.onNative?.(model,method,args);
  let rows;
  if(method==="read"){assert.deepEqual(args.fields,[...CREDIT_ACCOUNTING_SOURCE_FIELDS[model]]);assert.ok(args.ids.length<=100);rows=f.records[model].filter(r=>args.ids.includes(r.id));}
  else {assert.ok(["account.move","payment.transaction"].includes(model));assert.deepEqual(args.fields,["id"]);assert.equal(args.limit,21);assert.equal(args.order,"id asc");const r=f.input.request.refund.expected;assert.deepEqual(args.domain,model==="account.move"?[["company_id","=",1],["reversed_entry_id","=",r.invoiceId],["move_type","=","out_refund"]]:[["company_id","=",1],["source_transaction_id","=",r.transactionId],["operation","=","refund"]]);rows=f.records[model].filter(row=>args.domain.every(([field,op,value])=>op==="="&&id(row[field])===value)).slice(0,args.limit);}
  rows=rows.map(row=>Object.fromEntries(["id",...args.fields].map(k=>[k,row[k]])));if(f.reverse)rows.reverse();return structuredClone(rows);
 };
 f.stripeRead=async path=>{f.reads.push(path);await f.onProvider?.(path);assert.ok(Object.hasOwn(f.provider,path));return structuredClone(f.provider[path]);};
 f.options={rpc:f.rpc,stripeRead:f.stripeRead,providerId:f.input.request.refund.expected.providerId,stripeAccountId:f.input.request.refund.expected.stripeAccountId};
 f.source=createMerchandiseCreditAccountingSource(f.options);return f;
}
function stable(e){const {observedAt,...rest}=e;assert.match(observedAt,/^2026-/);return rest;}
test("actual pinned two-credit accounting proves each native and provider binding with hashed server-only evidence",async()=>{
 const f=fixture();assert.equal(f.actualProviderRequests,false);assert.equal(f.automaticPdfGenerated,false);assert.match(f.provenance,/Actual pinned Odoo20/);
 const e=await f.source.verify(f.input);assert.equal(e.totalMinor,2000);assert.equal(e.priorTotalMinor,1000);assert.equal(e.currentAmountMinor,1000);assert.equal(e.parentAmountMinor,5000);assert.equal(e.bindings.length,2);assert.deepEqual(e.scope,{companyId:1,websiteId:1,currency:"USD",mode:"test",providerId:f.options.providerId,stripeAccountId:f.options.stripeAccountId});
 assert.equal(e.nativeOrderId,f.input.result.nativeOrderId);assert.equal(e.operationKey,f.input.request.refund.expected.operationKey);assert.equal(e.creditRequestSha256,f.input.request.requestSha256);
 for(const [i,b] of [f.input.priorCredits[0],f.input].entries()){const proof=e.bindings[i];for(const key of ["paymentId","creditId","refundId","refundTransactionId"])assert.equal(proof[key],b.result[key]);assert.equal(proof.amountMinor,1000);assert.equal(proof.creditRequestSha256,b.request.requestSha256);assert.equal(proof.refundRequestSha256,b.request.refund.requestSha256);assert.ok(proof.partialReconcileId>0);assert.ok(proof.fullReconcileId>0);assert.match(proof.reviewSha256,/^[a-f0-9]{64}$/);}
 for(const key of ["nativeSha256","providerSha256","inputSha256","sourceFingerprint"])assert.match(e[key],/^[a-f0-9]{64}$/);
 assert.equal(new Set(e.bindings.map(b=>b.paymentId)).size,2);assert.equal(new Set(e.bindings.map(b=>b.creditId)).size,2);assert.equal(new Set(e.bindings.map(b=>b.fullReconcileId)).size,2);
 assert.ok(JSON.stringify(e).length<8000);assert.doesNotMatch(JSON.stringify(e),/client_secret|x_tngo_credit_claims|reconciled_line_ids|reviewedSnapshot/);
 assert.ok(f.calls.every(c=>["read","search_read"].includes(c.method)));assert.ok(f.reads.includes("/v1/refunds?charge=ch_synthetic&limit=21"));
});
test("stable evidence sorts native rows and provider history",async()=>{const f=fixture(),a=stable(await f.source.verify(f.input));f.reverse=true;f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data.reverse();assert.deepEqual(stable(await f.source.verify(f.input)),a);});
test("configuration and retained current/prior result substitutions fail before reads",async t=>{
 for(const [name,change] of [["bad account",f=>f.options.stripeAccountId="acct_other"],["bad provider",f=>f.options.providerId++],["request hash",f=>f.input.request.requestSha256="0".repeat(64)],["applied",f=>f.input.result.applied=false],["payment",f=>f.input.result.paymentId=999999],["credit",f=>f.input.result.creditId=999999],["refund ID",f=>f.input.result.refundId="re_foreign"],["mode",f=>f.input.result.mode="live"],["extra input",f=>f.input.browserProof=true],["prior hash",f=>f.input.priorCredits[0].result.requestSha256="0".repeat(64)],["approved refund amount",f=>f.input.approvedRefund.request.expected.amountMinor++],["approved refund failed",f=>f.input.approvedRefund.result.status="failed"],["approved refund identity",f=>f.input.approvedRefund.result.refundId="re_foreign"],["missing exact review",f=>delete f.input.review],["prior missing review",f=>delete f.input.priorCredits[0].review]])await t.test(name,async()=>{const f=fixture();change(f);const source=createMerchandiseCreditAccountingSource(f.options);await assert.rejects(source.verify(f.input));assert.equal(f.calls.length,0);assert.equal(f.reads.length,0);});
});
test("current cumulative total requires the complete retained prior credit set",async t=>{
 for(const [name,change] of [["missing prior",f=>f.input.priorCredits=[]],["duplicate prior",f=>f.input.priorCredits.push(structuredClone(f.input.priorCredits[0]))],["prior cap",f=>f.input.priorCredits=Array.from({length:20},()=>f.input.priorCredits[0])]])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.verify(f.input));assert.equal(f.calls.length,0);});
});
test("native current and prior scope, receipt, child, payment and credit substitutions fail",async t=>{
 const cases=[
 ["order company",f=>f.order().company_id=[3,"Other"]],["order site",f=>f.order().website_id=[3,"Other"]],["order not test",f=>f.order().tngo_merchandise_test_order=false],
 ["claim missing",(f,p)=>delete f.order().x_tngo_credit_claims[f.bundle(p).request.refund.expected.operationKey]],["claim applied false",(f,p)=>f.receipt(p).applied=false],["claim request changed",(f,p)=>f.receipt(p).request.requestSha256="0".repeat(64)],["claim review changed",(f,p)=>f.receipt(p).snapshot[12]=999],["claim original changed",(f,p)=>f.receipt(p).invoiceSnapshot[12]=999],
 ["refund receipt failed",(f,p)=>f.order().x_tngo_refund_claims[f.bundle(p).request.refund.expected.operationKey].status="failed"],
 ["child pending",(f,p)=>f.child(p).state="pending"],["child not processed",(f,p)=>f.child(p).is_post_processed=false],["child live",(f,p)=>f.child(p).is_live=true],["child amount",(f,p)=>f.child(p).amount=-9],["child provider",(f,p)=>f.child(p).provider_reference="re_other"],["child foreign parent",(f,p)=>f.child(p).source_transaction_id=[999999,"Other"]],
 ["payment foreign transaction",(f,p)=>f.payment(p).payment_transaction_id=[999999,"Other"]],["payment supplier",(f,p)=>f.payment(p).partner_type="supplier"],["payment foreign partner",(f,p)=>f.payment(p).partner_id=[999999,"Other"]],["payment not reconciled",(f,p)=>f.payment(p).state="paid"],["payment amount",(f,p)=>f.payment(p).amount=9],["payment selected invoice",(f,p)=>f.payment(p).invoice_ids=[f.invoice().id]],["payment missing reconciled invoice",(f,p)=>f.payment(p).reconciled_invoice_ids=[]],
 ["credit draft",(f,p)=>f.credit(p).state="draft"],["credit unpaid",(f,p)=>f.credit(p).payment_state="not_paid"],["credit residual",(f,p)=>f.credit(p).amount_residual=1],["credit foreign reversal",(f,p)=>f.credit(p).reversed_entry_id=[999999,"Other"]],["credit date",(f,p)=>f.credit(p).date="2026-10-07"],["credit foreign payment",(f,p)=>f.credit(p).reconciled_payment_ids=[999999]],["credit changed product",(f,p)=>f.product(p).name="Changed"],["credit changed unit price",(f,p)=>f.product(p).price_unit=24],
 ["receivable residual",(f,p)=>f.target(p).amount_residual=1],["receivable foreign partner",(f,p)=>f.target(p).partner_id=[999999,"Other"]],["receivable unreconciled",(f,p)=>f.target(p).reconciled=false],["receivable full changed",(f,p)=>f.target(p).full_reconcile_id=[999999,"Other"]]
 ];
 for(const prior of [false,true])for(const [name,change] of cases)await t.test((prior?"prior ":"current ")+name,async()=>{const f=fixture();change(f,prior);await assert.rejects(f.source.verify(f.input));});
});
test("aggregate totals cannot conceal exchanged credit/payment relationships",async()=>{
 const f=fixture(),a=f.credit().id,b=f.credit(true).id;f.payment().reconciled_invoice_ids=[b];f.payment(true).reconciled_invoice_ids=[a];await assert.rejects(f.source.verify(f.input));
 const g=fixture(),aPair=g.row("account.partial.reconcile",g.target().matched_credit_ids[0]),bPair=g.row("account.partial.reconcile",g.target(true).matched_credit_ids[0]);[aPair.credit_move_id,bPair.credit_move_id]=[bPair.credit_move_id,aPair.credit_move_id];await assert.rejects(g.source.verify(g.input),{code:"CREDIT_ACCOUNTING_RECONCILIATION_CHANGED"});
});
test("full reconciliation must contain exactly the expected two lines and one pair",async t=>{
 for(const [name,change] of [["extra line",row=>row.reconciled_line_ids.push(999999)],["missing line",row=>row.reconciled_line_ids.pop()],["extra pair",row=>row.partial_reconcile_ids.push(999999)],["foreign pair",row=>row.partial_reconcile_ids=[999999]]])await t.test(name,async()=>{const f=fixture(),full=f.row("account.full.reconcile",id(f.target().full_reconcile_id));change(full);await assert.rejects(f.source.verify(f.input));});
});
test("approved snapshot cannot hide changed allocation or original invoice provenance",async()=>{
 const f=fixture();f.product().quantity=0.5;f.input.review.snapshot[13][0][4]=0.5;f.receipt().snapshot[13][0][4]=0.5;await assert.rejects(f.source.verify(f.input),{code:"CREDIT_ACCOUNTING_ALLOCATION_CHANGED"});
 const g=fixture();g.records["sale.order.line"][0].order_id=[999999,"Foreign"];await assert.rejects(g.source.verify(g.input));
});
test("unclaimed, unreviewed or unknown native history cannot be ignored",async t=>{
 for(const [name,change] of [["extra refund child",f=>f.records["payment.transaction"].push({...f.child(),id:999999,state:"pending"})],["extra reversed credit",f=>f.records["account.move"].push({...f.credit(),id:999999,state:"draft"})],["extra credit receipt",f=>f.order().x_tngo_credit_claims.unknown={}],["extra refund receipt",f=>f.order().x_tngo_refund_claims.unknown={}],["foreign order invoice",f=>f.order().invoice_ids.push(999999)]])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.verify(f.input),{code:"CREDIT_ACCOUNTING_HISTORY_CHANGED"});});
});
test("current and earlier provider refunds must independently remain succeeded and exactly bound",async t=>{
 for(const prior of [false,true])for(const [key,value] of Object.entries({status:"failed",charge:"ch_foreign",payment_intent:"pi_foreign",amount:999,currency:"eur",metadata:{}}))await t.test((prior?"prior ":"current ")+key,async()=>{const f=fixture();f.refund(prior)[key]=value;await assert.rejects(f.source.verify(f.input),{code:"CREDIT_ACCOUNTING_PROVIDER_CHANGED"});});
});
test("provider parent and completeness checks reject mismatched current total",async t=>{
 for(const [name,change] of [["wrong account",f=>f.provider["/v1/account"].id="acct_other"],["live balance",f=>f.provider["/v1/balance"].livemode=true],["PI live",f=>f.provider["/v1/payment_intents/pi_synthetic"].livemode=true],["disputed charge",f=>f.provider["/v1/charges/ch_synthetic"].disputed=true],["aggregate more",f=>f.provider["/v1/charges/ch_synthetic"].amount_refunded=3000],["aggregate less",f=>f.provider["/v1/charges/ch_synthetic"].amount_refunded=1000],["history truncated",f=>f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].has_more=true],["history extra",f=>f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data.push({...f.refund(),id:"re_external",status:"pending"})],["history missing",f=>f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data.pop()],["history failed",f=>f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data[0].status="failed"],["history duplicate",f=>f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data[1]=structuredClone(f.provider["/v1/refunds?charge=ch_synthetic&limit=21"].data[0])]])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.verify(f.input));});
});
test("late provider failure or native receipt drift before return rejects evidence",async()=>{
 const f=fixture(),path="/v1/refunds/"+f.input.result.refundId;f.onProvider=p=>{if(p===path&&f.reads.filter(v=>v===path).length===2)f.refund().status="failed";};await assert.rejects(f.source.verify(f.input),{code:"CREDIT_ACCOUNTING_PROVIDER_CHANGED"});
 const g=fixture();g.onNative=model=>{if(model==="sale.order"&&g.calls.filter(c=>c.model===model).length===2)g.receipt().applied=false;};await assert.rejects(g.source.verify(g.input),{code:"CREDIT_ACCOUNTING_CHANGED"});
});
test("incomplete, duplicate or over-cap native read records fail closed",async t=>{
 for(const [name,change] of [["missing full reconcile",f=>f.records["account.full.reconcile"].pop()],["missing line",f=>f.records["account.move.line"].pop()],["duplicate payment",f=>f.records["account.payment"].push({...f.payment()})],["missing required field",f=>delete f.credit().amount_tax],["invalid revision",f=>f.payment().write_date=false],["journal cap",f=>f.credit().line_ids=Array.from({length:101},(_,i)=>i+1)]])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.source.verify(f.input));});
});
test("caller mutation during native reads cannot replace captured request or approval",async()=>{const f=fixture(),expectedCredit=f.input.result.creditId;f.onNative=()=>{f.input.result.creditId=999999;f.input.review.snapshot[12]=1;};const e=await f.source.verify(f.input);assert.equal(e.bindings.at(-1).creditId,expectedCredit);});

test("whole input digest includes retained approved refund acknowledgement",async()=>{const f=fixture(),a=await f.source.verify(f.input);f.input.approvedRefund.result.nativeState=f.input.approvedRefund.result.nativeState==="done"?"pending":"done";const b=await f.source.verify(f.input);assert.equal(a.nativeSha256,b.nativeSha256);assert.equal(a.providerSha256,b.providerSha256);assert.notEqual(a.inputSha256,b.inputSha256);assert.notEqual(a.sourceFingerprint,b.sourceFingerprint);});
