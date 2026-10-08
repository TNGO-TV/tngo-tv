import {load} from "../helpers/studios-fixture.mjs";
import {merchandiseAccountMappingFixture} from "./merchandise-account-mapping-fixture.mjs";
/** Real reviewed wrapper, registry, journal, commerce and payment composition.
 * Native/provider effects are injected; this is not fixed-native-HTTP acceptance. */
export async function reviewedPaymentFixture(t){
 const f=await merchandiseAccountMappingFixture(t),deps={...f.deps,...await load("lib/domain/merchandise-payment-session.ts")};
 Object.assign(deps,await load("lib/server/merchandise-payments.ts",deps));
 const review={beforePaid:null,afterPaid:null,beforeJournal:null,afterJournal:null,losePaid:false,loseJournal:false,paid:false,completions:0,settlements:0};
 const db={prepare:f.db.prepare,batch:async statements=>{
  const paid=statements.some(s=>s.sql.startsWith("UPDATE merchandise_orders SET status="));
  const journal=statements.some(s=>s.sql.startsWith("INSERT INTO merchandise_payment_operations"));
  if(paid)await review.beforePaid?.();if(journal)await review.beforeJournal?.();
  const result=await f.db.batch(statements);
  if(paid){await review.afterPaid?.();if(review.losePaid){review.losePaid=false;throw Error("Synthetic lost paid commit reply");}}
  if(journal){await review.afterJournal?.();if(review.loseJournal){review.loseJournal=false;throw Error("Synthetic lost journal commit reply");}}
  return result;
 }};
 const gross=JSON.parse(f.raw.prepare("SELECT native_json FROM merchandise_orders WHERE id=?").get(f.order.orderId).native_json).totalMinor;
 const gateway={...f.gateway,settlement:async()=>{review.settlements++;return {nativeOrderId:200,revision:"2026-10-08T00:03:00.000Z",currency:"USD",grossMinor:gross,paid:review.paid,disputed:false,refundedMinor:0,paymentTransactionId:review.paid?701:null,invoiceIds:review.paid?[901]:[],creditNoteIds:[],fulfilment:[]};}};
 // Replace only the protected native/provider composition boundary with injected
 // adapters; the reviewed wrapper and its transactional mapping checks are actual source.
 const createProtectedMerchandiseRuntime=options=>{
  const operations=deps.createMerchandisePaymentOperations({db:options.db,adapters:{...f.adapters,binding:async account=>(await options.approvedAccount(account)).binding},now:()=>f.control.now});
  const commerce=f.api.createMerchandiseCommerce({db:options.db,gateway,paymentConfigured:true});
  return {origin:"https://testing.example.test",commerce,payments:deps.createMerchandisePayments({commerce,operations,origin:"https://testing.example.test",complete:async()=>{review.completions++;}})};
 };
 Object.assign(deps,await load("lib/server/merchandise-reviewed-runtime.ts",{...deps,createProtectedMerchandiseRuntime}));
 await f.asOwner(()=>f.registry.provision(f.input));
 const make=()=>f.asUser(()=>deps.createReviewedMerchandiseRuntime({db,fetch:async()=>{throw Error("No real network allowed in composition fixture");}}));
 const request=(runtime,action,operation)=>f.asUser(()=>runtime.payments.execute(f.account,f.order.orderId,{action,accountScope:f.order.accountScope,expectedVersion:f.order.version,...(operation?{operationId:operation.operationId,expectedOperationVersion:operation.version}:{})}));
 const processed=async runtime=>{let r=await request(runtime,"begin");for(let i=0;i<3;i++)r=await request(runtime,"advance",r.operation);return r;};
 const revokeMapping=()=>f.asOwner(()=>f.registry.revoke(f.revoke));
 const replaceMapping=()=>f.asOwner(()=>f.registry.provision({...f.input,expectedRevision:1,requestId:"reviewed-replace-002",approvedAccount:{...f.approvedAccount,binding:{...f.binding,revision:2}}}));
 const paidState=()=>f.raw.prepare("SELECT version,status,settlement_json FROM merchandise_orders WHERE id=?").get(f.order.orderId);
 const paidReceipts=()=>f.raw.prepare("SELECT count(*) n FROM merchandise_order_events WHERE order_id=? AND action='paid'").get(f.order.orderId).n;
 return {...f,deps,review,make,request,processed,revokeMapping,replaceMapping,paidState,paidReceipts};
}
