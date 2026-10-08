import test from "node:test";
import assert from "node:assert/strict";
import {refundRuntimeFixture} from "./support/merchandise-refund-runtime-fixture.mjs";
test("protected owner runtime joins paid source, fixed transports and retained claim/process journal",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime();let op=await f.runtimeBegin(runtime);assert.equal(op.phase,"reviewed");assert.equal(f.runtimeControl.runs,0);
 op=await f.runtimeAdvance(runtime,op);assert.equal(op.phase,"native_claimed");op=await f.runtimeAdvance(runtime,op);assert.equal(op.phase,"provider_observed");assert.equal(op.providerStatus,"succeeded");
 assert.equal(f.runtimeControl.children,1);assert.equal(f.runtimeControl.refunds,1);assert.doesNotMatch(f.durableRefund(),/_secret_|sk_test_/);
 assert.equal(f.refundRow().credit_note_id,null);assert.ok(f.runtimeControl.calls.every(c=>["https://tngo-tv.odoo.com","https://api.stripe.com"].includes(new URL(c.url).origin)));
});
test("runtime requires current owner, active target mapping and exact configured provider before credentials",async t=>{
 const f=await refundRuntimeFixture(t);await assert.rejects(f.asUser(()=>f.deps.createProtectedMerchandiseRefundRuntime(f.options)));
 f.configuration.providerId++;await assert.rejects(f.makeRuntime(),{code:"REFUND_CUSTOMER_BINDING_CHANGED"});f.configuration.providerId--;
 await f.revokeMapping();await assert.rejects(f.makeRuntime());assert.equal(f.runtimeControl.keys,0);
});
test("runtime captures configured dependencies and rejects a different target account",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime();f.options.getOdooKey=async()=>{throw Error("Changed caller callback");};f.configuration.origin="https://changed.example.test";
 assert.equal((await f.runtimeBegin(runtime)).phase,"reviewed");assert.equal(runtime.origin,"https://testing.example.test");
 await assert.rejects(f.asOwner(()=>runtime.refunds.get("clerk:user_foreign","merch_refund_"+"a".repeat(64))),{code:"REFUND_TARGET_ACCOUNT_CHANGED"});
});
test("mapping revoked during credential retrieval blocks HTTP dispatch and journal acceptance",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime();f.runtimeControl.keyHook=async()=>{f.runtimeControl.keyHook=null;await f.revokeMapping();};
 await assert.rejects(f.runtimeBegin(runtime));assert.equal(f.runtimeControl.calls.length,0);assert.equal(f.refundRow(),undefined);
});
test("mapping revoked on native read response suppresses accepted source",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime();f.runtimeControl.hook=async()=>{f.runtimeControl.hook=null;await f.revokeMapping();};
 await assert.rejects(f.runtimeBegin(runtime));assert.equal(f.refundRow(),undefined);assert.equal(f.runtimeControl.runs,0);
});
test("mapping revoked at refund acceptance batch rolls back without dispatch",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime();f.refundControl.beforeWrite=async()=>{f.refundControl.beforeWrite=null;await f.revokeMapping();};
 await assert.rejects(f.runtimeBegin(runtime));assert.equal(f.refundRow(),undefined);assert.equal(f.runtimeControl.runs,0);
});
test("owner revoked after native claim keeps the uncertain retained intent and suppresses result",async t=>{
 const f=await refundRuntimeFixture(t),runtime=await f.makeRuntime(),op=await f.runtimeBegin(runtime);
 f.runtimeControl.hook=async kind=>{if(kind==="claim")f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();};
 await assert.rejects(f.runtimeAdvance(runtime,op));assert.equal(f.runtimeControl.children,1);assert.equal(f.runtimeControl.refunds,0);assert.equal(f.refundRow().phase,"reviewed");assert.ok(f.refundRow().lease_token);
});
