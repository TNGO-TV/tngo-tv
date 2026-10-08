import test from "node:test";
import assert from "node:assert/strict";
import {refundNativeSourceFixture,fixedRefundNativeSourceFixture} from "./support/merchandise-refund-native-source-fixture.mjs";
test("fixed paid source produces exact validated request and bounded secret-free evidence",async()=>{
 const f=await refundNativeSourceFixture(),r=await f.read();assert.equal(r.request.expected.transactionId,701);assert.equal(r.request.expected.chargeId,"ch_fixture");assert.equal(r.request.expected.amountMinor,123);assert.deepEqual(r.request.expected.priorRefunds,[]);assert.equal(r.evidence.remainingMinor,10000);
 assert.deepEqual(await f.deps.validateNativeRefundRequest(r.request),r.request);assert.doesNotMatch(JSON.stringify(r),/client_secret|_secret_|sk_test_/);assert.ok(JSON.stringify(r).length<2500);assert.equal(f.control.customerCalls,2);
});
test("fully reconciled prior refund history is exact and penny amounts preserve remaining balance",async()=>{
 const f=await refundNativeSourceFixture();f.prior(123);f.input.amountMinor=9877;const r=await f.read();assert.deepEqual(r.request.expected.priorRefunds,[[702,"re_prior0",123]]);assert.deepEqual(r.evidence.creditNoteIds,[802]);assert.equal(r.evidence.remainingMinor,9877);
});
for(const [name,mutate] of [["account",f=>f.input.accountUserId="clerk:user_other"],["company",f=>f.input.approvedAccount.binding.companyId=3],["order",f=>f.input.orderId="merch_"+"f".repeat(64)],["operation",f=>f.input.operationKey="foreign"],["invoice boolean",f=>f.input.invoiceId=true],["amount",f=>f.input.amountMinor=10001],["journal",f=>f.input.paidJournal.preparationSha256="invalid"]])test("invalid protected source rejects before native reads: "+name,async()=>{
 const f=await refundNativeSourceFixture();mutate(f);await assert.rejects(f.read());assert.equal(f.control.nativeCalls.length,0);assert.equal(f.control.stripeCalls.length,0);
});
for(const [name,mutate] of [["company",f=>f.records["sale.order"][0].company_id=3],["partner",f=>f.records["sale.order"][0].partner_id=999],["checkout PI",f=>f.records["sale.order"][0].x_tngo_checkout_processing.paymentIntentId="pi_foreign"],["checkout preparation",f=>f.records["sale.order"][0].x_tngo_checkout_processing.request.preparationSha256="f".repeat(64)],["checkout customer",f=>f.records["sale.order"][0].x_tngo_checkout_processing.request.stripeCustomerId="cus_foreign"],["provider key",f=>f.records["payment.provider"][0].stripe_publishable_key="pk_test_foreign"],["live provider",f=>f.records["payment.provider"][0].is_live=true],["parent PI",f=>f.records["payment.transaction"][0].provider_reference="pi_foreign"],["parent accounting",f=>f.records["payment.transaction"][0].is_post_processed=false],["parent invoices",f=>f.records["payment.transaction"][0].invoice_ids=[801,899]],["invoice residual",f=>f.records["account.move"][0].amount_residual=1],["invoice total",f=>f.records["account.move"][0].amount_total=99],["shipping parent",f=>f.records["res.partner"][1].parent_id=999]])test("native paid identity or accounting substitution rejects: "+name,async()=>{
 const f=await refundNativeSourceFixture();mutate(f);await assert.rejects(f.read());
});
for(const status of ["draft","pending","cancel","error"])test("unresolved native refund blocks new intent: "+status,async()=>{
 const f=await refundNativeSourceFixture();f.prior();f.records["payment.transaction"][1].state=status;await assert.rejects(f.read());
});
test("foreign native refund partner, missing credit, duplicate provider ID and insufficient remainder reject",async()=>{
 for(const mutate of [f=>f.records["payment.transaction"][1].partner_id=999,f=>f.records["account.move"][1].payment_state="not_paid",f=>{f.prior();f.records["payment.transaction"][2].provider_reference="re_prior0";},f=>f.input.amountMinor=10000]){const f=await refundNativeSourceFixture();f.prior();mutate(f);await assert.rejects(f.read());}
});
for(const [name,mutate] of [["account",f=>f.provider.account.id="acct_foreign"],["live",f=>f.provider.balance.livemode=true],["customer",f=>f.provider.intent.customer="cus_foreign"],["dispute",f=>f.provider.charge.disputed=true],["capture",f=>f.provider.charge.captured=false],["has more",f=>f.provider.hasMore=true],["external pending",f=>f.provider.refunds.push({object:"refund",id:"re_external",payment_intent:"pi_fixture",charge:"ch_fixture",amount:1,currency:"usd",status:"pending"})]])test("independent provider substitution or incomplete history rejects: "+name,async()=>{
 const f=await refundNativeSourceFixture();mutate(f);await assert.rejects(f.read());
});
test("unlisted or failed prior provider refunds reject even with matching amount totals",async()=>{
 for(const change of ["missing","failed","foreign-charge"]){const f=await refundNativeSourceFixture();f.prior();if(change==="missing")f.control.onStripe=path=>{if(path.includes("?charge="))f.provider.refunds=[];};if(change==="failed")f.provider.refunds[0].status="failed";if(change==="foreign-charge")f.provider.refunds[0].charge="ch_foreign";await assert.rejects(f.read());}
});
test("native, provider and approved customer changes during repeated reads reject",async()=>{
 for(const kind of ["native","provider","customer"]){const f=await refundNativeSourceFixture();let n=0;
  if(kind==="native")f.control.onNative=model=>{if(model==="sale.order"&&++n===2)f.records[model][0].write_date="2026-10-08 00:02:00";};
  if(kind==="provider")f.control.onStripe=path=>{if(path==="/v1/payment_intents/pi_fixture"&&++n===2)f.provider.intent.description="changed";};
  if(kind==="customer")f.control.onCustomer=()=>{if(f.control.customerCalls===2)f.mapping.stripeCustomerId="cus_rebound";};
  await assert.rejects(f.read());
 }
});
test("new intent reader rejects own prior operation and native refund history over the claim bound",async()=>{
 const f=await refundNativeSourceFixture();f.prior();f.records["payment.transaction"][1].reference=f.input.operationKey;await assert.rejects(f.read());
 const g=await refundNativeSourceFixture();for(let i=0;i<20;i++)g.prior(1);await assert.rejects(g.read());
});
test("caller mutation during first read does not rewrite captured reviewed amount",async()=>{
 const f=await refundNativeSourceFixture();f.control.onNative=()=>{f.input.amountMinor=999;f.input.paidJournal.paymentIntentId="pi_changed";};const r=await f.read();assert.equal(r.request.expected.amountMinor,123);assert.equal(r.request.expected.paymentIntentId,"pi_fixture");
});

test("complete paid-source reader traverses the fixed JSON2 and Stripe transports",async()=>{
 const f=await fixedRefundNativeSourceFixture();f.prior(123);const r=await f.read();assert.deepEqual(r.request.expected.priorRefunds,[[702,"re_prior0",123]]);assert.equal(r.evidence.remainingMinor,9877);
 assert.ok(f.httpCalls.some(c=>c.url.endsWith("/payment.transaction/search_read")&&c.args.limit===101));assert.ok(f.httpCalls.some(c=>c.url.endsWith("/v1/refunds?charge=ch_fixture&limit=21")));assert.ok(f.httpCalls.some(c=>c.args?.fields.includes("x_tngo_merchandise_test_order")));
 assert.ok(f.httpCalls.every(c=>!c.url.endsWith("/run")));assert.doesNotMatch(JSON.stringify(r),/secret/);
});
test("fixed transports preserve complete-history failure and final native drift rejection",async()=>{
 const f=await fixedRefundNativeSourceFixture();f.provider.hasMore=true;await assert.rejects(f.read(),{code:"REFUND_SOURCE_PROVIDER_HISTORY_INCOMPLETE"});
 const g=await fixedRefundNativeSourceFixture();let reads=0;g.control.onNative=model=>{if(model==="sale.order"&&++reads===2)g.records[model][0].transaction_ids.push(999);};await assert.rejects(g.read(),{code:"REFUND_SOURCE_CHANGED"});
});

test("prior refunds reject individually wrong credits even when aggregate totals match",async()=>{
 const f=await refundNativeSourceFixture();f.prior(100);f.prior(200);for(const id of [802,803])f.records["account.move"].find(r=>r.id===id).amount_total=1.5;
 await assert.rejects(f.read(),{code:"REFUND_SOURCE_ACCOUNTING_UNVERIFIED"});
});
for(const [field,value] of [["company_id",3],["partner_id",999],["currency_id",3],["payment_transaction_id",999],["payment_type","inbound"],["partner_type","supplier"],["amount",2],["state","in_process"],["move_id",false],["reconciled_invoice_ids",[]],["reconciled_invoice_ids",[801]],["reconciled_invoice_ids",[802,803]]])test("prior refund exact outbound payment rejects substituted "+field+":"+JSON.stringify(value),async()=>{
 const f=await refundNativeSourceFixture();f.prior();f.records["account.payment"][0][field]=value;await assert.rejects(f.read());
});
test("each prior refund requires its own payment and reconciled credit",async()=>{
 for(const kind of ["payment","credit","parent-payment","payment-move"]){const f=await refundNativeSourceFixture();f.prior();f.prior();
  if(kind==="payment")f.records["payment.transaction"][2].payment_id=902;
  if(kind==="credit")f.records["account.payment"][1].reconciled_invoice_ids=[802];
  if(kind==="parent-payment")f.records["payment.transaction"][1].payment_id=901;
  if(kind==="payment-move")f.records["account.payment"][1].move_id=1002;
  await assert.rejects(f.read());
 }
});
test("prior payment journal entry must remain posted with exact company and currency",async()=>{
 for(const [key,value] of [["state","draft"],["company_id",3],["currency_id",3],["move_type","out_invoice"]]){const f=await refundNativeSourceFixture();f.prior();f.records["account.move"].find(r=>r.id===1002)[key]=value;await assert.rejects(f.read());}
});
test("authoritative reconciliation accepts empty original payment selection and optional exact child credit binding",async()=>{
 for(const linked of [false,true]){const f=await refundNativeSourceFixture();f.prior();if(linked)f.records["payment.transaction"][1].invoice_ids=[802];
  assert.deepEqual(f.records["account.payment"][0].invoice_ids,[]);const result=await f.read();assert.deepEqual(result.evidence.creditNoteIds,[802]);}
});
test("foreign child invoice binding or commercial partner does not establish prior accounting",async()=>{
 for(const kind of ["child","invoice-commercial","credit-commercial","partner-commercial"]){const f=await refundNativeSourceFixture();f.prior();
  if(kind==="child")f.records["payment.transaction"][1].invoice_ids=[801];
  if(kind==="invoice-commercial")f.records["account.move"].find(r=>r.id===801).commercial_partner_id=999;
  if(kind==="credit-commercial")f.records["account.move"].find(r=>r.id===802).commercial_partner_id=999;
  if(kind==="partner-commercial")f.records["res.partner"][0].commercial_partner_id=999;
  await assert.rejects(f.read());}
});
test("prior payment reconciliation drift on repeated fixed HTTP read rejects",async()=>{
 const f=await fixedRefundNativeSourceFixture();f.prior();let reads=0;f.control.onNative=model=>{if(model==="account.payment"&&++reads===2)f.records[model][0].reconciled_invoice_ids=[];};await assert.rejects(f.read(),{code:"REFUND_SOURCE_CHANGED"});
});

test("two distinct exactly reconciled refunds retain individual amounts",async()=>{
 const f=await fixedRefundNativeSourceFixture();f.prior(100);f.prior(200);const result=await f.read();assert.deepEqual(result.request.expected.priorRefunds,[[702,"re_prior0",100],[703,"re_prior1",200]]);assert.deepEqual(result.evidence.creditNoteIds,[802,803]);assert.equal(result.evidence.remainingMinor,9700);
});
test("commercial customer contact uses its verified commercial partner for outbound accounting",async()=>{
 const f=await refundNativeSourceFixture();f.prior();f.records["res.partner"][0].parent_id=999;f.records["res.partner"][0].commercial_partner_id=999;
 for(const move of f.records["account.move"])move.commercial_partner_id=999;f.records["account.payment"][0].partner_id=999;
 assert.deepEqual((await f.read()).evidence.creditNoteIds,[802]);
});
