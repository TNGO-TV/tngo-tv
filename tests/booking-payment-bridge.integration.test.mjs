import assert from "node:assert/strict";
import test from "node:test";
import {timingSafeEqual} from "node:crypto";
import {bookingPaymentFixture} from "./support/booking-payment-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await bookingPaymentFixture(t),deps={...f.deps};
 for(const file of ["lib/domain/booking-payment-bridge.ts","lib/server/booking-payment-proof.ts","lib/server/booking-payment-bridge.ts",
  "lib/server/booking-payment-bridge-client.ts","lib/server/odoo-appointment-reader.ts","lib/server/odoo-native-read-transport.ts","lib/server/booking-payment-vps-bridge.ts"])
  Object.assign(deps,await load(file,deps));
 const server=deps.createBookingPaymentBridgeService({db:f.db,stripeRead:f.stripeRead}),token="c".repeat(64);
 const factory=deps.createBookingPaymentBridgeService;
 const route=await load("app/api/internal/odoo/booking-payments/route.ts",{
  ...deps,...await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual}),
  ...await load("lib/server/odoo-bridge-body.ts"),
  env:{TNGO_ODOO_COMMERCE_TOKEN:token,TNGO_ODOO_CRM_TOKEN:"a".repeat(64),TNGO_ODOO_CATALOG_TOKEN:"b".repeat(64)},
  getD1:()=>f.db,createBookingPaymentBridgeService:options=>factory({...options,stripeRead:f.stripeRead}),
 });
 const controls={loseAck:false,failJournal:false,onAppRequest:null},appCalls=[];
 const fetch=async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/booking-payments");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");
  assert.equal(init.headers.authorization,"Bearer "+token);assert.equal(init.credentials,"omit");assert.equal(init.cache,"no-store");
  const input=JSON.parse(init.body);appCalls.push(structuredClone(input));controls.onAppRequest?.(input);
  const result=await route.POST(new Request(url,init));
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  if(input.operation==="observe"&&controls.loseAck&&result.ok){controls.loseAck=false;throw Error("Synthetic lost bridge acknowledgement");}
  return result;
 };
 const client=deps.createBookingPaymentBridgeClient({origin:"https://tngo.tv",token,fetch});
 let saved=null,tail=Promise.resolve();
 const journal={transaction(callback){
  const next=tail.then(()=>callback({read:async()=>structuredClone(saved),write:async value=>{
   if(controls.failJournal){controls.failJournal=false;throw Error("Synthetic journal write failure");}
   saved=structuredClone(value);
  }}));tail=next.catch(()=>{});return next;
 }};
 const bridge=deps.createBookingPaymentVpsBridge({origin:"https://tngo.tv",client,journal,mappings:{get:async()=>f.paymentControl.mapping},
  getApiKey:async()=>"fixture_booking_key",nativeFetch:f.nativeFetch});
 async function envelope(){
  const source=await client.read(f.bookingId),result=await f.paymentReader.get(f.bookingId,source.source);
  const {source:_source,...metadata}=source;void _source;
  return {operation:"observe",...metadata,...result,providerProofRefs:result.observation.paidMinor?{paymentIntentId:f.intent.id,refundIds:[...f.stripe.keys()].filter(k=>k.startsWith("/v1/refunds/")).map(k=>k.split("/").at(-1)).sort()}:null};
 }
 const proofRequest=async()=>{
  const e=await envelope();delete e.observation;return {...e,operation:"payment-proof"};
 };
 return {...f,deps,server,client,controls,appCalls,bridge,envelope,proofRequest,journal:()=>structuredClone(saved),injectJournal:value=>{saved=structuredClone(value);}};
}
test("actual HTTP route/VPS reader/client/Worker proof/service chain commits paid booking with no native secret crossing",async t=>{
 const f=await fixture(t);const result=await f.bridge.run(f.bookingId);
 assert.equal(result.ok,true);assert.equal(result.replayed,false);assert.equal((await f.financial()).paymentState,"paid");
 assert.equal(f.journal().pending,null);assert.ok(f.appCalls.some(c=>c.operation==="payment-proof"));
 assert.equal(JSON.stringify(f.appCalls).includes("fixture_booking_key"),false);assert.equal(JSON.stringify(f.appCalls).includes("client_secret"),false);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='instructor.payment.mapping.bound'").get().n,1);
 assert.equal((await f.bridge.run(f.bookingId)).replayed,true);assert.equal(f.counts().observations,1);
});
test("refund and dispute lifecycle reuses the exact bridge proof and native source",async t=>{
 const f=await fixture(t);await f.bridge.run(f.bookingId);f.refund(100);await f.bridge.run(f.bookingId);
 assert.equal((await f.financial()).refundedMinor,100);
 f.charge.disputed=true;await f.bridge.run(f.bookingId);assert.equal((await f.financial()).allocation.settlement,"held");
 f.charge.disputed=false;await f.bridge.run(f.bookingId);assert.equal(f.counts().observations,4);
});
test("native pending state does not request Stripe proof or fabricate revenue",async t=>{
 const f=await fixture(t);f.native.get("payment.transaction:701").state="pending";
 await f.bridge.run(f.bookingId);assert.equal((await f.financial()).paymentState,"pending");
 assert.equal(f.appCalls.filter(c=>c.operation==="payment-proof").length,0);
});
test("lost acknowledgement retains exact envelope and retries without another native read",async t=>{
 const f=await fixture(t);f.controls.loseAck=true;
 await assert.rejects(f.bridge.run(f.bookingId),/BOOKING_BRIDGE_UNAVAILABLE/);
 const pending=f.journal().pending,calls=f.calls.length;
 assert.ok(pending);assert.equal(f.counts().observations,1);assert.equal((await f.bridge.run(f.bookingId)).replayed,true);
 assert.equal(f.calls.length,calls);assert.equal(f.journal().pending,null);assert.equal(f.counts().observations,1);
});
test("historical replay acknowledges its old receipt without reverting newer disputed state",async t=>{
 const f=await fixture(t);const e=await f.envelope();await f.server.handle(e);
 f.charge.disputed=true;const newer=await f.envelope();await f.server.handle(newer);
 const result=await f.server.handle(e);assert.equal(result.replayed,true);assert.equal((await f.financial()).paymentState,"disputed");
 assert.equal(f.counts().observations,2);
});
test("financial sequence protects an old uncommitted paid proof from rolling back newer dispute",async t=>{
 const f=await fixture(t),old=await f.envelope();f.charge.disputed=true;const newer=await f.envelope();await f.server.handle(newer);
 await assert.rejects(f.server.handle(old),/BOOKING_PAYMENT_SEQUENCE_CHANGED/);assert.equal((await f.financial()).paymentState,"disputed");
});
test("failed first journal write prevents a financial commit; rerun recovers",async t=>{
 const f=await fixture(t);f.controls.failJournal=true;
 await assert.rejects(f.bridge.run(f.bookingId),/Synthetic journal write failure/);assert.equal(f.counts().observations,0);
 await f.bridge.run(f.bookingId);assert.equal(f.counts().observations,1);
});
test("mapping identity is immutable across first proof retries before any payment is committed",async t=>{
 const f=await fixture(t),proof=await f.proofRequest();await f.server.handle(proof);
 const other={...proof,mapping:{...proof.mapping,stripeCustomerId:"cus_other"}};
 await assert.rejects(f.server.handle(other),/BOOKING_PAYMENT_MAPPING_ALREADY_BOUND/);
 assert.equal(f.counts().observations,0);
});
test("Worker proof returns a minimal selected DTO and no provider secret or unrequested fields",async t=>{
 const f=await fixture(t),proof=await f.proofRequest();
 f.charge.billing_details={name:"NEVER_RETURN"};f.intent.metadata={private:"NEVER_RETURN"};
 const result=await f.server.handle(proof);
 assert.deepEqual(Object.keys(result).sort(),["charge","intent","refunds"]);
 assert.equal(JSON.stringify(result).includes("DO_NOT_PERSIST"),false);assert.equal(JSON.stringify(result).includes("NEVER_RETURN"),false);
});
test("Worker rechecks independent Stripe proof before accepting an observation",async t=>{
 const f=await fixture(t),e=await f.envelope();f.charge.disputed=true;
 await assert.rejects(f.server.handle(e),/BOOKING_PAYMENT_PROOF_MISMATCH/);assert.equal(f.counts().observations,0);
});
test("Worker rejects omitted, foreign and duplicated refund proof identifiers",async t=>{
 const f=await fixture(t);f.refund(100);const e=await f.envelope();
 await assert.rejects(f.server.handle({...e,providerProofRefs:{paymentIntentId:f.intent.id,refundIds:[]}}),/BOOKING_PAYMENT_PROOF_MISMATCH/);
 await assert.rejects(f.server.handle({...e,providerProofRefs:{paymentIntentId:f.intent.id,refundIds:["re_booking502","re_booking502"]}}),/BOOKING_BRIDGE_INVALID_REQUEST/);
 f.stripe.get("/v1/refunds/re_booking502").charge="ch_other";
 await assert.rejects(f.server.handle(e),/BOOKING_STRIPE_REFUND_UNVERIFIED/);assert.equal(f.counts().observations,0);
});
test("current booking source change during Worker provider reads rejects the proof",async t=>{
 const f=await fixture(t),proof=await f.proofRequest();
 f.paymentControl.onStripeRead=()=>f.raw.prepare("UPDATE instructor_booking_records SET version=version+1 WHERE id=?").run(f.bookingId);
 await assert.rejects(f.server.handle(proof),/BOOKING_PAYMENT_SOURCE_CHANGED/);assert.equal(f.counts().observations,0);
});
test("no current booking receipt means no source/proof access",async t=>{
 const f=await fixture(t),proof=await f.proofRequest();
 f.raw.prepare("DELETE FROM outbox_events WHERE topic=?").run(f.deps.BOOKING_TOPIC);
 const reads=f.stripeCalls.length;await assert.rejects(f.server.handle(proof),/BOOKING_RECEIPT_MISSING/);assert.equal(f.stripeCalls.length,reads);
});
test("extra RPC fields, invalid tenant or account substitution cannot reach provider",async t=>{
 const f=await fixture(t),e=await f.envelope(),before=f.stripeCalls.length;
 for(const input of [{operation:"read",bookingId:f.bookingId,model:"res.users"},{...e,mapping:{...e.mapping,companyId:2}},
  {...e,observation:{...e.observation,client_secret:"forbidden"}},{...e,operation:"read-provider",path:"/v1/customers"},
  {...e,mapping:{...e.mapping,accountUserId:"clerk:user_other"}}])await assert.rejects(f.server.handle(input));
 assert.equal(f.stripeCalls.length,before);assert.equal(f.counts().observations,0);
});
test("uncommitted stale provider observation expires rather than getting a fresh timestamp",async t=>{
 const f=await fixture(t),e=await f.envelope();e.observation.observedAt=new Date(Date.now()-1200000).toISOString();
 // Native fixture write_date is older still, preserving valid timestamp order.
 await assert.rejects(f.server.handle(e),/BOOKING_PAYMENT_OBSERVATION_EXPIRED/);assert.equal(f.counts().observations,0);
});
test("pending journal will not use a substituted current protected mapping",async t=>{
 const f=await fixture(t);f.controls.loseAck=true;await assert.rejects(f.bridge.run(f.bookingId));
 f.paymentControl.mapping={...f.paymentMapping,revision:2};
 await assert.rejects(f.bridge.run(f.bookingId),/BOOKING_BRIDGE_JOURNAL_CONFLICT/);assert.ok(f.journal().pending);
});
test("concurrent passes serialize through durable journal and converge",async t=>{
 const f=await fixture(t);const results=await Promise.all([f.bridge.run(f.bookingId),f.bridge.run(f.bookingId)]);
 assert.equal(results.filter(r=>r.replayed===false).length,1);assert.equal(f.counts().observations,1);
});

test("proof refuses a mapping that differs from an existing financial contract before provider reads",async t=>{
 const f=await fixture(t);await f.reconcile();const proof=await f.proofRequest();proof.mapping={...proof.mapping,revision:2};
 const before=f.stripeCalls.length;await assert.rejects(f.server.handle(proof),/BOOKING_PAYMENT_CONTRACT_CHANGED/);assert.equal(f.stripeCalls.length,before);
});
test("partial mapping audit/outbox failure rolls back and never reaches provider",async t=>{
 const f=await fixture(t),proof=await f.proofRequest(),before=f.stripeCalls.length;f.control.skipOutbox=true;
 await assert.rejects(f.server.handle(proof),/BOOKING_PAYMENT_MAPPING_UNAVAILABLE/);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='instructor.payment.mapping.bound'").get().n,0);
 assert.equal(f.stripeCalls.length,before);f.control.skipOutbox=false;await f.server.handle(proof);
});
test("bridge transport rejects redirects and oversized responses without exposing provider bodies",async t=>{
 const f=await fixture(t),config={origin:"https://tngo.tv",token:"c".repeat(64)};
 for(const fetch of [
  async()=>({redirected:true,url:"https://other.test"}),
  async()=>new Response("not consumed",{headers:{"content-type":"application/json","content-length":"32769"}}),
  async()=>Response.json({error:{code:"PRIVATE_UPSTREAM_DETAILS"}} ,{status:500})
 ]){
  const client=f.deps.createBookingPaymentBridgeClient({...config,fetch});
  await assert.rejects(client.read(f.bookingId),e=>/BOOKING_BRIDGE_(REDIRECT_REJECTED|RESPONSE_TOO_LARGE|HTTP_FAILED)/.test(e.message));
 }
});
test("commerce client bounds a stalled response body and cancels it on timeout",async t=>{
 const f=await fixture(t);let canceled=false;
 const client=f.deps.createBookingPaymentBridgeClient({origin:"https://tngo.tv",token:"c".repeat(64),timeoutMs:100,
  fetch:async()=>new Response(new ReadableStream({cancel(){canceled=true;}}),{headers:{"content-type":"application/json"}})});
 await assert.rejects(client.read(f.bookingId),/BOOKING_BRIDGE_TIMEOUT/);assert.equal(canceled,true);
});

test("malformed pending journal is retained and cannot silently start a replacement observation",async t=>{
 const f=await fixture(t);
 const bad={schemaVersion:1,origin:"https://tngo.tv",bookingId:f.bookingId,pending:false};f.injectJournal(bad);
 await assert.rejects(f.bridge.run(f.bookingId),/BOOKING_BRIDGE_INVALID_REQUEST/);
 assert.deepEqual(f.journal(),bad);assert.equal(f.appCalls.length,0);assert.equal(f.calls.length,0);
});

test("fresh same-state reconciliation rechecks provider proof instead of acknowledging the prior sequence",async t=>{
 const f=await fixture(t);await f.bridge.run(f.bookingId);const e=await f.envelope();
 f.charge.disputed=true;const before=f.stripeCalls.length;
 await assert.rejects(f.server.handle(e),/BOOKING_PAYMENT_PROOF_MISMATCH/);
 assert.ok(f.stripeCalls.length>before);assert.equal(f.counts().observations,1);
});
test("only the exact committed observation can recover a historical acknowledgement without new provider reads",async t=>{
 const f=await fixture(t),e=await f.envelope();await f.server.handle(e);
 f.charge.disputed=true;const before=f.stripeCalls.length;
 assert.equal((await f.server.handle(e)).replayed,true);assert.equal(f.stripeCalls.length,before);
 const changed=structuredClone(e);changed.observation.observedAt=new Date(Date.parse(e.observation.observedAt)+1).toISOString();
 await assert.rejects(f.server.handle(changed),/BOOKING_PAYMENT_SEQUENCE_CHANGED/);
 assert.equal(f.counts().observations,1);
});
